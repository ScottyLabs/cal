"""Changing or canceling some of the dates of an event that repeats: one of them, or one and all later ones."""

from collections.abc import Collection
from datetime import date, datetime, timezone
from itertools import takewhile
from typing import Any, NamedTuple
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.event_occurrence import dates_in_rule
from app.models.event_page import signup_end
from app.models.goes_on import copy_of, go_on_as
from app.models.going import day_of
from app.models.models import (
    Event,
    EventOccurrence,
    EventOverride,
    RecurrenceExdate,
    RecurrenceRdate,
    RecurrenceRule,
)
from app.models.recurrence_rule import (
    end_of,
    get_rrule_from_db_rule,
    is_on_pattern,
    recurrence_rule_to_dict,
)
from app.utils.date import infer_semester_from_datetime

# What can be different on one date.
TEXTS = {"title", "description", "location"}
OF_ONE_DATE = TEXTS | {"start_datetime", "end_datetime"}


def usual_start(event: Event, shown: EventOccurrence) -> datetime:
    """When this date would start if it was like the others. The exceptions of a rule are found by that."""
    now = datetime.now(timezone.utc)
    return next(
        start
        for start, row in dates_in_rule(event, now)
        if row["start_datetime"] == shown.start_datetime
    )


def _pattern_from(event: Event, start: datetime) -> dict[str, Any]:
    """What is left of the pattern from this date on: its frequency and count."""
    rule = event.recurrence_rules[0]
    if not rule.count:
        return {"frequency": rule.frequency, "count": None}
    dates = get_rrule_from_db_rule(rule, ZoneInfo(event.event_timezone))
    left = rule.count - sum(1 for _ in takewhile(lambda date_: date_ < start, dates))
    # After the last one there are only the dates that were added.
    return {"frequency": rule.frequency if left else None, "count": left or None}


def as_of(event: Event, shown: EventOccurrence) -> dict[str, Any]:
    """The columns of an event that repeats, and its rule, as if this date was the first."""
    rule = event.recurrence_rules[0]
    left = _pattern_from(event, usual_start(event, shown))
    pattern = recurrence_rule_to_dict(rule) | {
        "frequency": left["frequency"] and left["frequency"].value,
        "count": left["count"],
    }
    return {
        **event.as_dict(),
        **{name: getattr(shown, name) for name in OF_ONE_DATE},
        "signup_closes": signup_end(event, shown.start_datetime),
        "recurrence_rule": pattern,
    }


def closes_for_first(
    event: Event, shown: EventOccurrence, closes: datetime
) -> datetime:
    """When sign-ups close for the first date, if they close then for this one."""
    zone = ZoneInfo(event.event_timezone)
    before = shown.start_datetime.astimezone(zone) - closes.astimezone(zone)
    first = next(iter(get_rrule_from_db_rule(event.recurrence_rules[0], zone)))
    return first - before


def take_change(db: Session, event: Event, usual: datetime) -> dict[str, str]:
    """Makes the date that would start then like the others again. Gives the texts that it had for itself."""
    texts, rule = {}, event.recurrence_rules[0]
    for change in rule.event_overrides:
        if change.recurrence_date == usual:
            for name in TEXTS:
                if (text := getattr(change, f"new_{name}")) is not None:
                    texts[name] = text
            db.delete(change)
    db.flush()
    db.expire(rule, ["event_overrides"])
    return texts


def set_change(
    db: Session,
    event: Event,
    usual: datetime,
    texts: dict[str, str],
    start: datetime,
    end: datetime,
) -> None:
    """Makes the date that would start then different from the others, if it is. Call take_change() before."""
    own: dict[str, Any] = {
        f"new_{name}": text
        for name, text in texts.items()
        if text != (getattr(event, name) or "")
    }
    if start != usual:
        own["new_start"] = start
    if end - start != event.end_datetime - event.start_datetime:
        own["new_end"] = end
    if own:
        rule = event.recurrence_rules[0]
        db.add(EventOverride(rrule_id=rule.id, recurrence_date=usual, **own))


def change_date(
    db: Session, event: Event, shown: EventOccurrence, fields: dict[str, Any]
) -> datetime:
    """Makes this date different from the others. `fields`: some of OF_ONE_DATE. Gives when it starts now."""
    usual = usual_start(event, shown)
    texts = take_change(db, event, usual)
    texts |= {name: fields[name] or "" for name in TEXTS & fields.keys()}
    start = fields.get("start_datetime", shown.start_datetime)
    end = fields.get("end_datetime", shown.end_datetime)
    set_change(db, event, usual, texts, start, end)
    return start


class Shift(NamedTuple):
    """How a host moved one date: its times before and after, on the clock that the event had then."""

    was: datetime
    was_end: datetime
    start: datetime
    end: datetime

    @classmethod
    def between(
        cls, event: Event, shown: EventOccurrence, fields: dict[str, Any]
    ) -> "Shift":
        """Call it before the event changes."""
        zone = ZoneInfo(event.event_timezone)
        new_zone = ZoneInfo(fields.get("event_timezone", zone.key))
        was = shown.start_datetime, shown.end_datetime
        now = (
            fields.get(name, at)
            for name, at in zip(("start_datetime", "end_datetime"), was, strict=True)
        )
        return cls(
            *(at.astimezone(zone) for at in was),
            *(at.astimezone(new_zone) for at in now),
        )

    def of(self, event: Event, usual: datetime) -> dict[str, datetime]:
        """The times of another event, of which a date starts then, once it moved in the same way. What the host left alone stays its own. Its day only changes with one that was on its pattern: a date that was moved to a Thursday says nothing of the Tuesdays."""
        there = usual.astimezone(self.was.tzinfo)
        day, hour = there.date(), there.time()
        if is_on_pattern(event.recurrence_rules[0], self.was):
            day += self.start.date() - self.was.date()
        if self.start.time() != self.was.time():
            hour = self.start.time()
        length = event.end_datetime - event.start_datetime
        if self.end - self.start != self.was_end - self.was:
            length = self.end - self.start
        start = datetime.combine(day, hour, self.start.tzinfo)
        return {"start_datetime": start, "end_datetime": start + length}


def _is_only_date(event: Event) -> bool:
    rule = event.recurrence_rules[0]
    if rule.frequency and not rule.count and not rule.until:
        return False
    # The last ones can be too far away to be stored.
    ends = [rule.until, *(added.rdate for added in rule.recurrence_rdates)]
    last = max(filter(None, [datetime.now(timezone.utc), *ends]))
    return len(dates_in_rule(event, last)) == 1


def skip_date(db: Session, event: Event, shown: EventOccurrence) -> bool:
    """Leaves this date out. False if it is the only one."""
    if _is_only_date(event):
        return False
    rule = event.recurrence_rules[0]
    usual = usual_start(event, shown)
    db.add(RecurrenceExdate(rrule_id=rule.id, exdate=usual))
    for change in rule.event_overrides:
        if change.recurrence_date == usual:
            db.delete(change)
    return True


def _earlier(event: Event, shown: EventOccurrence) -> dict[datetime, datetime]:
    """{when it would be: when it is} of the dates that stay when this one and all later ones change: those that are before it, or would be."""
    start = usual_start(event, shown)
    return {
        usual: row["start_datetime"]
        for usual, row in dates_in_rule(event, datetime.now(timezone.utc))
        if usual < start or row["start_datetime"] < shown.start_datetime
    }


def stop_before(event: Event, start: datetime) -> None:
    """Ends the pattern on its last day before `start`, if it goes on until then."""
    rule = event.recurrence_rules[0]
    dates = iter(get_rrule_from_db_rule(rule, ZoneInfo(event.event_timezone)))
    *_, last = takewhile(lambda date_: date_ < start, dates)
    if not rule.until or rule.until >= start:
        rule.until, rule.count = end_of(last), None


def _cut(
    db: Session,
    event: Event,
    start: datetime,
    earlier: Collection[datetime],
    later: RecurrenceRule | None = None,
) -> None:
    """Ends the rule before `start`. What is different from there on goes to the `later` rule, or away. Those of the `earlier` dates that would come after it stay, one by one."""
    rule = event.recurrence_rules[0]
    stay = {usual for usual in earlier if usual > start}
    added = {date_.rdate for date_ in rule.recurrence_rdates}
    for exception, at in [
        *((x, x.exdate) for x in rule.recurrence_exdates),
        *((x, x.rdate) for x in rule.recurrence_rdates),
        *((x, x.recurrence_date) for x in rule.event_overrides),
    ]:
        if at < start or at in stay:
            continue
        if later:
            exception.rrule_id = later.id
        else:
            db.delete(exception)
    db.add_all(RecurrenceRdate(rrule_id=rule.id, rdate=at) for at in stay - added)
    if later:
        db.add_all(RecurrenceExdate(rrule_id=later.id, exdate=at) for at in stay)
    if min(earlier) > start:
        rule.frequency = rule.count = rule.until = None
    elif rule.frequency:
        stop_before(event, start)


def end_before(db: Session, event: Event, shown: EventOccurrence) -> bool:
    """Leaves out this date and all later ones. False if there are no others."""
    earlier = _earlier(event, shown)
    if earlier:
        _cut(db, event, usual_start(event, shown), earlier)
    return bool(earlier)


def split(db: Session, event: Event, shown: EventOccurrence) -> Event:
    """Ends the series before this date, and gives another one that is the same from there on. Without earlier dates it is the event itself."""
    rule = event.recurrence_rules[0]
    start, earlier = usual_start(event, shown), _earlier(event, shown)
    left = _pattern_from(event, start)
    from_here: dict[str, Any] = {
        "start_datetime": start,
        "end_datetime": start + (event.end_datetime - event.start_datetime),
    }
    if not earlier:
        event.signup_closes = signup_end(event, start)
        for name, value in from_here.items():
            setattr(event, name, value)
        rule.start_datetime = start
        rule.frequency, rule.count = left["frequency"], left["count"]
        db.flush()
        return event

    # An import would look for it in its list, and not find it.
    not_listed = dict.fromkeys(
        ("calendar_source_id", "agent_run_id", "ical_uid", "also_at")
    )
    if event.calendar_source_id:
        not_listed["source_url"] = None
    semester = infer_semester_from_datetime(start)
    later = copy_of(event, **not_listed, **from_here, semester=semester)
    db.add(later)
    db.flush()
    later_rule = copy_of(rule, event_id=later.id, start_datetime=start, **left)
    db.add(later_rule)
    db.flush()
    go_on_as(db, event, later, shown.start_datetime, set(earlier.values()))
    _cut(db, event, start, earlier, later_rule)
    db.flush()
    db.expire_all()
    return later


def find_later(
    events: list[Event], day: date | None
) -> tuple[Event, EventOccurrence] | None:
    """The date of these series on this day, or the one that moved from there. Without a day the next one."""
    dates = [(event, shown) for event in events for shown in event.event_occurrences]
    dates.sort(key=lambda pair: pair[1].start_datetime)
    if day is None:
        now = datetime.now(timezone.utc)
        return next((pair for pair in dates if pair[1].over_at > now), None)

    def away(pair: tuple[Event, EventOccurrence]) -> int:
        event, shown = pair
        return abs((day_of(shown.start_datetime, event.event_timezone) - day).days)

    nearest = min(dates, key=away, default=None)
    return nearest if nearest and away(nearest) < 7 else None
