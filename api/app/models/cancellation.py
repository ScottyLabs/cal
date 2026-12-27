"""What is left of an event that is deleted while people still want to go."""

from collections.abc import Iterable
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.going import day_of, who_goes
from app.models.models import Cancellation, EventOccurrence


def remember_canceled(db: Session, event_ids: Iterable[int]) -> list[Cancellation]:
    """Call it before these are deleted. Everyone who goes keeps the dates to come, as canceled."""
    canceled = []
    now = datetime.now(timezone.utc)
    dates = db.scalars(
        select(EventOccurrence)
        .where(
            EventOccurrence.event_id.in_(list(event_ids)),
            EventOccurrence.end_datetime > now,
        )
        .order_by(EventOccurrence.start_datetime)
    )
    for date in dates:
        event = date.event
        day = day_of(date.start_datetime, event.event_timezone)
        canceled += [
            Cancellation(
                user_id=user_id,
                event_id=event.id,
                org_id=event.org_id,
                host=event.org.name,
                title=date.title,
                location=date.location,
                start_datetime=date.start_datetime,
                end_datetime=date.end_datetime,
                is_all_day=date.is_all_day,
                event_timezone=event.event_timezone,
            )
            for user_id in who_goes(db, event, day)
        ]
    db.add_all(canceled)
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


def find_canceled(db: Session, event_id: int) -> dict[str, str] | None:
    """What to say to someone with an old link. Its title and time were public."""
    row = db.scalar(
        select(Cancellation)
        .where(Cancellation.event_id == event_id)
        .order_by(Cancellation.start_datetime)
        .limit(1)
    )
    return row and {
        "canceled": row.title,
        "host": row.host,
        "day": day_of(row.start_datetime, row.event_timezone).isoformat(),
    }
