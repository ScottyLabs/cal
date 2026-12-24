# # handles DB logic
from datetime import datetime, timezone

from sqlalchemy import func, select

from app.models.models import EventOccurrence, SyncedEvent


def save_google_event(db, row, user_id, local_event_id, google_event_id, copy):
    """Remembers the copy Google has now. `row`: the one to change, or None for a new one."""
    row = row or SyncedEvent(user_id=user_id, local_event_id=local_event_id)
    row.google_event_id = google_event_id
    row.fingerprint = copy.fingerprint
    row.title = copy.body["summary"]
    row.start = copy.start.isoformat()
    row.end = copy.end.isoformat()
    row.synced_at = datetime.now(timezone.utc)
    db.add(row)


def get_google_events_for_user(db, user_id):
    return (
        db.query(SyncedEvent).filter_by(user_id=user_id).order_by(SyncedEvent.id).all()
    )


def delete_google_events_for_user(db, user_id):
    db.query(SyncedEvent).filter_by(user_id=user_id).delete()


def last_ends(db, local_event_ids: list[str]) -> dict[str, datetime]:
    """When the last date of these whole events ends."""
    ends = db.execute(
        select(EventOccurrence.event_id, func.max(EventOccurrence.end_datetime))
        .where(EventOccurrence.event_id.in_([int(id_) for id_ in local_event_ids]))
        .group_by(EventOccurrence.event_id)
    )
    return {str(event_id): end for event_id, end in ends}
