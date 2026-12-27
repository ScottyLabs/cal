"""Days without classes, and a series that leaves them out."""

import re
from datetime import date, datetime, timezone

from sqlalchemy.orm import Session, object_session

from app.models.event_occurrence import dates_in_rule
from app.models.going import day_of
from app.models.models import AcademicDate, Event, RecurrenceExdate

_OFF = re.compile(r"\bno classes\b|\b(university|offices) (is|are) closed\b", re.I)


def is_off(academic: AcademicDate) -> bool:
    """A break or a holiday. Not a day without exams, or a deadline."""
    return bool(_OFF.search(academic.note or ""))


def _days_off(event: Event) -> set[date]:
    db = object_session(event)
    assert db
    return {each.day for each in db.query(AcademicDate) if is_off(each)}


def _left_out(event: Event, off: set[date]) -> list[RecurrenceExdate]:
    zone = event.event_timezone
    return [
        left
        for left in event.recurrence_rules[0].recurrence_exdates
        if day_of(left.exdate, zone) in off
    ]


def _still_in(event: Event, off: set[date]) -> list[datetime]:
    """When its dates on those days would be. The first one is where the host put it."""
    zone = event.event_timezone
    return [
        usual
        for usual, row in dates_in_rule(event, datetime.now(timezone.utc))
        if usual > event.start_datetime and day_of(row["start_datetime"], zone) in off
    ]


def skips_days_off(event: Event) -> bool:
    off = _days_off(event)
    return bool(_left_out(event, off)) and not _still_in(event, off)


def keep_days_off(db: Session, event: Event) -> None:
    """Puts back what skip_days_off() left out."""
    for left in _left_out(event, _days_off(event)):
        db.delete(left)
    db.flush()
    db.expire(event.recurrence_rules[0], ["recurrence_exdates"])


def skip_days_off(db: Session, event: Event) -> None:
    db.expire(event, ["recurrence_rules"])
    rule = event.recurrence_rules[0]
    off = _still_in(event, _days_off(event))
    db.add_all(RecurrenceExdate(rrule_id=rule.id, exdate=usual) for usual in off)
    db.flush()
    db.expire(rule, ["recurrence_exdates"])
