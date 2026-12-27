"""How often someone may do what others hear of. This is counted for each person, and apart from what they made, so that deleting it does not start the count again."""

from datetime import datetime, timedelta, timezone

from flask import abort
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.models import Action
from app.utils.auth import me

DAY = timedelta(days=1)

HOSTS_ASKED_A_DAY = 10


def count_action(db: Session, kind: str, most: int, refusal: str) -> None:
    """Call it before the caller does this. When they did it `most` times in the last 24 hours, they hear the `refusal`."""
    # Two at once would both be the last one.
    db.execute(select(func.pg_advisory_xact_lock(me().id)))
    done = select(func.count()).where(
        Action.user_id == me().id,
        Action.kind == kind,
        Action.at > datetime.now(timezone.utc) - DAY,
    )
    if (db.scalar(done) or 0) >= most:
        abort(429, refusal)
    db.add(Action(user_id=me().id, kind=kind))
