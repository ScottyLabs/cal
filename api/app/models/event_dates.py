"""Changing or canceling some of the dates of an event that repeats: one of them, or one and all later ones."""

from datetime import date, datetime, timedelta, timezone
from itertools import takewhile
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import inspect, select, update
from sqlalchemy.orm import Session

from app.models.event_occurrence import dates_in_rule
from app.models.event_page import signup_end
from app.models.going import day_of
from app.models.models import (
    Event,
    EventHost,
    EventOccurrence,
    EventOverride,
    EventPicture,
    GoingDate,
    RecurrenceExdate,
    RecurrenceRule,
    Update,
    UserSavedEvent,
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


def skip_date(db: Session, event: Event, shown: EventOccurrence) -> bool:
    """Leaves this date out. False if it is the only one."""
    now = datetime.now(timezone.utc)
    if len(dates_in_rule(event, now)) == 1:
        return False
    rule = event.recurrence_rules[0]
    usual = usual_start(event, shown)
    db.add(RecurrenceExdate(rrule_id=rule.id, exdate=usual))
    for change in rule.event_overrides:
        if change.recurrence_date == usual:
            db.delete(change)
    return True


def _exceptions(rule: RecurrenceRule, start: datetime) -> list:
    """Those of this date and the later ones."""
    return [
        *(x for x in rule.recurrence_exdates if x.exdate >= start),
        *(x for x in rule.recurrence_rdates if x.rdate >= start),
        *(x for x in rule.event_overrides if x.recurrence_date >= start),
    ]


def _end_before(event: Event, start: datetime) -> None:
    rule = event.recurrence_rules[0]
    if not rule.frequency:
        return
    midnight = start.astimezone(ZoneInfo(event.event_timezone)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    rule.until, rule.count = midnight - timedelta(seconds=1), None


def end_before(db: Session, event: Event, shown: EventOccurrence) -> bool:
    """Leaves out this date and all later ones. False if there are no others."""
    start = usual_start(event, shown)
    if not _has_earlier(event, start):
        return False
    for exception in _exceptions(event.recurrence_rules[0], start):
        db.delete(exception)
    _end_before(event, start)
    return True


def _has_earlier(event: Event, start: datetime) -> bool:
    now = datetime.now(timezone.utc)
    return any(usual < start for usual, _ in dates_in_rule(event, now))


def split(db: Session, event: Event, shown: EventOccurrence) -> Event:
    """Ends the series the day before this date, and gives another one that is the same from there on, with the same people. Without earlier dates it is the event itself."""
    rule = event.recurrence_rules[0]
    start = usual_start(event, shown)
    from_here: dict[str, Any] = {
        "start_datetime": start,
        "end_datetime": start + (event.end_datetime - event.start_datetime),
        "signup_closes": signup_end(event, start),
    }
    left = _pattern_from(event, start)
    if not _has_earlier(event, start):
        for name, value in from_here.items():
            setattr(event, name, value)
        rule.start_datetime = start
        rule.frequency, rule.count = left["frequency"], left["count"]
        db.flush()
        return event

    copied = {c.key: getattr(event, c.key) for c in inspect(Event).column_attrs}
    # An import would look for it in its list, and not find it.
    not_listed = dict.fromkeys(("calendar_source_id", "agent_run_id", "ical_uid"))
    if event.calendar_source_id:
        not_listed["source_url"] = None
    semester = infer_semester_from_datetime(start)
    changed = {**not_listed, **from_here, "semester": semester, "follows_id": event.id}
    del copied["id"]
    later = Event(**{**copied, **changed})
    db.add(later)
    db.flush()

    names = [c.key for c in inspect(RecurrenceRule).column_attrs]
    pattern = {name: getattr(rule, name) for name in names if name != "id"}
    pattern |= {"event_id": later.id, "start_datetime": start, **left}
    later_rule = RecurrenceRule(**pattern)
    db.add(later_rule)
    db.flush()
    now = datetime.now(timezone.utc)
    moved = [
        row["start_datetime"]
        for usual, row in dates_in_rule(event, now)
        if usual >= start
    ]
    for exception in _exceptions(rule, start):
        exception.rrule_id = later_rule.id
    _end_before(event, start)
    if picture := db.get(EventPicture, event.id):
        db.add(EventPicture(event_id=later.id, jpeg=picture.jpeg))
    if second := event.second:
        names = [c.key for c in inspect(EventHost).column_attrs]
        same = {name: getattr(second, name) for name in names}
        db.add(EventHost(**{**same, "event_id": later.id}))
    _move_people(db, event, later, moved)
    db.flush()
    db.expire_all()
    return later


def _move_people(
    db: Session, event: Event, later: Event, starts: list[datetime]
) -> None:
    """With their answers about the dates that start then."""
    days = {day_of(start, event.event_timezone) for start in starts}
    db.execute(
        update(EventOccurrence)
        .where(
            EventOccurrence.event_id == event.id,
            EventOccurrence.start_datetime.in_(starts),
        )
        .values(event_id=later.id)
    )
    db.execute(
        update(GoingDate)
        .where(GoingDate.event_id == event.id, GoingDate.day.in_(days))
        .values(event_id=later.id)
    )
    for saved in db.query(UserSavedEvent).filter_by(event_id=event.id):
        db.add(
            UserSavedEvent(
                user_id=saved.user_id, event_id=later.id, saved_at=saved.saved_at
            )
        )
    db.execute(
        update(Update)
        .where(Update.event_id == event.id, Update.start_datetime.in_(starts))
        .values(event_id=later.id)
    )


def family(db: Session, event: Event) -> list[Event]:
    """The event, and all series that go on with it."""
    found = last = [event]
    while last:
        ids = [other.id for other in last]
        last = list(db.scalars(select(Event).where(Event.follows_id.in_(ids))))
        found = [*found, *last]
    return found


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
