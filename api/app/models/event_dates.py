"""Changing or canceling some of the dates of an event that repeats: one of them, or one and all later ones."""

from collections.abc import Collection
from datetime import date, datetime, timedelta, timezone
from itertools import takewhile
from typing import Any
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
from app.models.recurrence_rule import get_rrule_from_db_rule, recurrence_rule_to_dict
from app.utils.date import infer_semester_from_datetime

# What can be different on one date.
OF_ONE_DATE = {"title", "description", "start_datetime", "end_datetime", "location"}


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


def change_date(event: Event, shown: EventOccurrence, fields: dict[str, Any]) -> None:
    """Makes this date different from the others. `fields`: some of OF_ONE_DATE. What is as usual again is no exception any more."""
    rule = event.recurrence_rules[0]
    usual = usual_start(event, shown)
    change = next((o for o in rule.event_overrides if o.recurrence_date == usual), None)
    if not change:
        change = EventOverride(recurrence_date=usual)
        rule.event_overrides.append(change)
    for name in ("title", "description", "location"):
        if name in fields:
            is_usual = fields[name] == (getattr(event, name) or "")
            setattr(change, f"new_{name}", None if is_usual else fields[name])
    start = fields.get("start_datetime", shown.start_datetime)
    end = fields.get("end_datetime", shown.end_datetime)
    change.new_start = None if start == usual else start
    length = event.end_datetime - event.start_datetime
    change.new_end = None if end - start == length else end


def as_usual(event: Event, start: datetime, names: set[str]) -> None:
    """Drops what was different about these on the date that would start then."""
    for change in event.recurrence_rules[0].event_overrides:
        if change.recurrence_date == start:
            for name in names & {"title", "description", "location"}:
                setattr(change, f"new_{name}", None)
            if names & {"start_datetime", "end_datetime"}:
                change.new_start = change.new_end = None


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
        midnight = start.astimezone(ZoneInfo(event.event_timezone)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        rule.until, rule.count = midnight - timedelta(seconds=1), None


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
        return next((pair for pair in dates if pair[1].end_datetime > now), None)

    def away(pair: tuple[Event, EventOccurrence]) -> int:
        event, shown = pair
        return abs((day_of(shown.start_datetime, event.event_timezone) - day).days)

    nearest = min(dates, key=away, default=None)
    return nearest if nearest and away(nearest) < 7 else None
