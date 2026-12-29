"""Deletes what is of no use any more. The scraper runs it once a day, see JOBS there."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func
from sqlalchemy.orm import Session

from app.models.cancellation import forget_pictures
from app.models.limits import BETWEEN_CLAIMS
from app.models.models import (
    Action,
    Cancellation,
    Claim,
    DeletedAccount,
    Email,
    ImportBlock,
    Plan,
    Update,
)
from app.models.questions import forget_old

KEEP = timedelta(days=90)
KEEP_PLANS = timedelta(days=30)
KEEP_CLAIMS = timedelta(days=365)


def clean_up(db: Session) -> None:
    now = datetime.now(timezone.utc)
    # One that nobody saw is still news until its date.
    known = func.coalesce(Update.seen_at, Update.start_datetime, Update.ready_at)
    for old in (
        delete(Email).where(Email.next_try.is_(None), Email.created_at < now - KEEP),
        delete(Update).where(known < now - KEEP, Update.ready_at < now - KEEP),
        delete(Cancellation).where(Cancellation.end_datetime < now - KEEP),
        # Its source has not listed it since.
        delete(ImportBlock).where(ImportBlock.said_at < now - KEEP),
        delete(DeletedAccount).where(DeletedAccount.at < now - KEEP),
        delete(Plan).where(Plan.last_day < (now - KEEP_PLANS).date()),
        # Not those that are open.
        delete(Claim).where(Claim.decided_at < now - KEEP_CLAIMS),
        delete(Action).where(Action.at < now - BETWEEN_CLAIMS),
    ):
        db.execute(old)
    forget_pictures(db)
    forget_old(db)
