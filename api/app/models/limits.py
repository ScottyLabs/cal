"""How often someone may do what others hear of. This is counted for each person, and apart from what they made, so that deleting it does not start the count again."""

from datetime import datetime, timedelta, timezone

from flask import abort
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.models import Action, Event
from app.utils.auth import me

DAY = timedelta(days=1)
TOMORROW = "Try again tomorrow."

# For one person in 24 hours, with what they hear after that.
A_DAY = {
    "event": (10, "You've added 10 events today."),
    "plan": (20, "You've created 20 links today."),
    "host": (10, "You've invited 10 hosts today."),
    "claim": (5, "You've sent 5 requests today."),
    "message": (10, "You've sent 10 messages today."),
}
# From all of its hosts together, in 24 hours.
MESSAGES_FOR_AN_EVENT = 3
# After a no, the people of a host have some peace.
BETWEEN_CLAIMS = timedelta(days=7)


def _count(db: Session, kind: str, since: timedelta, *which) -> int:
    done = select(func.count()).where(
        Action.kind == kind, Action.at > datetime.now(timezone.utc) - since, *which
    )
    return db.scalar(done) or 0


def count_action(
    db: Session, kind: str, about: int | None = None, otherwise: str = TOMORROW
) -> None:
    """Call it before the caller does this. When it was too often, they hear why not, and what they can do `otherwise`."""
    # Two at once would both be the last one.
    db.execute(select(func.pg_advisory_xact_lock(me().id)))
    most, refusal = A_DAY[kind]
    if _count(db, kind, DAY, Action.user_id == me().id) >= most:
        abort(429, f"{refusal} {otherwise}")
    db.add(Action(user_id=me().id, kind=kind, about=about))


def count_claim(db: Session, org_id: int | None) -> None:
    ours = Action.user_id == me().id, Action.about == org_id
    if org_id and _count(db, "claim", BETWEEN_CLAIMS, *ours):
        abort(429, "You asked for this in the last week. Try again later.")
    count_action(db, "claim", org_id)


def count_message(db: Session, event: Event, otherwise: str = TOMORROW) -> None:
    """Of an event that is locked."""
    if _count(db, "message", DAY, Action.about == event.id) >= MESSAGES_FOR_AN_EVENT:
        sent = f"This event has sent {MESSAGES_FOR_AN_EVENT} messages today."
        abort(429, f"{sent} {otherwise}")
    count_action(db, "message", event.id, otherwise)
