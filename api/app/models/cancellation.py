"""What is left of a date that is canceled while people still want to go."""

from collections.abc import Iterable
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, contains_eager, selectinload

from app.models.going import day_of, load_answers
from app.models.hosts import host_names
from app.models.models import Cancellation, Event, EventHost, EventOccurrence
from app.models.schedule_sections import IS_CLASS


def cancel(
    db: Session, shown: EventOccurrence, user_ids: Iterable[int], message: str | None
) -> list[Cancellation]:
    """These people keep the date, as canceled."""
    event = shown.event
    canceled = [
        Cancellation(
            user_id=user_id,
            event_id=event.id,
            org_id=event.org_id,
            host=host_names(event),
            title=shown.title,
            location=shown.location,
            start_datetime=shown.start_datetime,
            end_datetime=shown.end_datetime,
            is_all_day=shown.is_all_day,
            event_timezone=event.event_timezone,
            message=message,
        )
        for user_id in user_ids
    ]
    db.add_all(canceled)
    return canceled


def remember_canceled(
    db: Session, event_ids: Iterable[int], message: str | None = None
) -> list[Cancellation]:
    """Call it before these are deleted, also with what they are in. Everyone who goes keeps the dates to come, as canceled."""
    ids = list(event_ids)
    now = datetime.now(timezone.utc)
    dates = db.scalars(
        select(EventOccurrence)
        .join(EventOccurrence.event)
        .options(
            contains_eager(EventOccurrence.event).options(
                selectinload(Event.org),
                selectinload(Event.second).joinedload(EventHost.org),
                selectinload(Event.recurrence_rules),
            )
        )
        .where(
            EventOccurrence.event_id.in_(ids),
            EventOccurrence.end_datetime > now,
            # People go to a class by their section.
            ~IS_CLASS,
        )
        .order_by(EventOccurrence.start_datetime)
    )
    goers = load_answers(db, ids)
    canceled = []
    for shown in dates:
        event = shown.event
        day = day_of(shown.start_datetime, event.event_timezone)
        who = goers(event.id, day if event.recurrence_rules else None)
        canceled += cancel(db, shown, who, message)
    return canceled


def canceled_sessions(
    db: Session, user_id: int, first: datetime, last: datetime
) -> list[dict[str, Any]]:
    """As the calendar has them. Nobody goes, so they take no time."""
    rows = db.scalars(
        select(Cancellation).where(
            Cancellation.user_id == user_id,
            Cancellation.start_datetime < last,
            Cancellation.end_datetime > first,
        )
    )
    return [
        {
            "event_id": row.event_id,
            "day": day_of(row.start_datetime, row.event_timezone).isoformat(),
            "title": row.title,
            "start": row.start_datetime.isoformat(),
            "end": row.end_datetime.isoformat(),
            "all_day": row.is_all_day,
            "timezone": row.event_timezone,
            "location": row.location,
            "host_id": row.org_id,
            "host": row.host,
            "kind": "event",
            "repeats": None,
            "going": False,
            "every": False,
            "canceled": True,
        }
        for row in rows
    ]


def find_canceled(
    db: Session, event_ids: Iterable[int], day: date | None
) -> dict[str, str | None] | None:
    """What to say to someone with an old link: about this day, or without one about the first. Its title and time were public."""
    rows = db.scalars(
        select(Cancellation)
        .where(Cancellation.event_id.in_(event_ids))
        .distinct(Cancellation.start_datetime)
        .order_by(Cancellation.start_datetime)
    )
    days = {day_of(row.start_datetime, row.event_timezone): row for row in rows}
    found = day if day else min(days, default=None)
    if not found or not (row := days.get(found)):
        return None
    return {
        "canceled": row.title,
        "host": row.host,
        "day": found.isoformat(),
        "message": row.message,
    }
