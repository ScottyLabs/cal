"""The dates of events. Each is stored, so that the calendar can look them up by day."""

from collections.abc import Iterable
from datetime import datetime, timedelta, timezone
from itertools import takewhile
from zoneinfo import ZoneInfo

from sqlalchemy import insert, or_
from sqlalchemy.orm import selectinload

from app.models.models import Event, EventOccurrence, RecurrenceRule
from app.models.recurrence_rule import get_rrule_from_db_rule

# How far ahead the dates of a repeating event are stored.
HORIZON = timedelta(days=180)


def build_occurrences(db, event_ids: Iterable[int]) -> None:
    """Store the dates of these events again, after they changed."""
    ids = list(event_ids)
    db.flush()
    events = (
        db.query(Event)
        .options(
            *(
                selectinload(Event.recurrence_rules).selectinload(dates)
                for dates in (
                    RecurrenceRule.recurrence_exdates,
                    RecurrenceRule.recurrence_rdates,
                    RecurrenceRule.event_overrides,
                )
            )
        )
        .filter(Event.id.in_(ids))
        .populate_existing()
        .all()
    )
    now = datetime.now(timezone.utc)
    rows = [row for event in events for row in occurrences_of(event, now)]
    db.query(EventOccurrence).filter(EventOccurrence.event_id.in_(ids)).delete(
        synchronize_session=False
    )
    if rows:
        db.execute(insert(EventOccurrence), rows)
    for event in events:
        for rule in event.recurrence_rules:
            rule.last_generated_at = now
    db.flush()


def occurrences_of(event: Event, now: datetime) -> list[dict]:
    """The columns of each date."""
    if not event.recurrence_rules:
        return [_row(event, event.start_datetime, event.end_datetime, "ONETIME")]
    rule = event.recurrence_rules[0]
    limit = now + HORIZON
    # Some calendars end an event before it starts.
    duration = max(event.end_datetime - event.start_datetime, timedelta(0))

    dates = get_rrule_from_db_rule(rule, ZoneInfo(event.event_timezone))
    extra = (date.rdate for date in rule.recurrence_rdates)
    if not rule.count:
        dates = takewhile(lambda day: day <= limit, dates)
        extra = (day for day in extra if day <= limit)
    skip = {date.exdate for date in rule.recurrence_exdates}
    changes = {change.recurrence_date: change for change in rule.event_overrides}

    rows = []
    for start in sorted({*dates, *extra} - skip):
        # An hour longer on the clock, also on the night that the clocks change.
        row = _row(event, start, start + duration, "RECURRING")
        if change := changes.get(start):
            row["start_datetime"] = change.new_start or start
            row["end_datetime"] = change.new_end or row["start_datetime"] + duration
            row["title"] = change.new_title or event.title
            # Empty is a change too.
            if change.new_description is not None:
                row["description"] = change.new_description
            if change.new_location is not None:
                row["location"] = change.new_location
        rows.append(row)
    return rows


def _row(event: Event, start: datetime, end: datetime, recurrence: str) -> dict:
    return {
        "event_id": event.id,
        "org_id": event.org_id,
        "category_id": event.category_id,
        "title": event.title,
        "start_datetime": start,
        "end_datetime": end,
        "event_saved_at": event.last_updated_at,
        "recurrence": recurrence,
        "is_all_day": event.is_all_day,
        "user_edited": event.user_edited,
        "description": event.description,
        "location": event.location,
        "source_url": event.source_url,
    }


def extend_occurrences(db) -> None:
    """Add the dates that have come within the HORIZON to events that repeat for longer than that."""
    rules = db.query(RecurrenceRule.event_id).filter(
        RecurrenceRule.count.is_(None),
        or_(
            RecurrenceRule.until.is_(None),
            RecurrenceRule.until > RecurrenceRule.last_generated_at + HORIZON,
        ),
        RecurrenceRule.last_generated_at
        < datetime.now(timezone.utc) - timedelta(days=7),
    )
    build_occurrences(db, [event_id for (event_id,) in rules])
