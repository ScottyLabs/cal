"""Who was there: guests who scanned the code on the screen at the door, and those whom a host checked in by hand."""

import time
from datetime import datetime, timedelta, timezone

from flask import current_app
from itsdangerous import Signer
from sqlalchemy import ColumnElement, and_, delete, select, true
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.going import day_key, day_of, who_goes
from app.models.models import CheckIn, EventOccurrence
from app.utils.auth import has_key

# Before it starts and after it ends.
AROUND = timedelta(hours=2)
# For how many minutes a key is good, with the one that it is from: long enough to scan it, but not to send a photo around. Whoever scanned it in time has longer, to sign in or up first.
MINUTES = {"code": 2, "scanned": 10}


def is_open(shown: EventOccurrence) -> bool:
    """Whether people can be checked in now."""
    now = datetime.now(timezone.utc)
    return shown.start_datetime - AROUND <= now <= shown.end_datetime + AROUND


def _day(shown: EventOccurrence):
    return day_of(shown.start_datetime, shown.event.event_timezone)


# ---- The key in the code


def _minute() -> int:
    return int(time.time() // 60)


def _keys(shown: EventOccurrence, kind: str) -> list[str]:
    """Those that are good now, the newest first. Nothing has to be stored for them."""
    signer = Signer(current_app.config["SECRET_KEY"], salt="door")
    about = f"{kind}/{shown.event_id}/{_day(shown)}"
    now = _minute()
    return [
        signer.get_signature(f"{about}/{now - ago}").decode()
        for ago in range(MINUTES[kind])
    ]


def door_key(shown: EventOccurrence) -> str:
    """For the code on the screen."""
    return _keys(shown, "code")[0]


def scanned_key(shown: EventOccurrence, key) -> str | None:
    """The one that is good for longer, for a good one from the screen. It cannot be exchanged for another. None for any other key."""
    scanned = _keys(shown, "scanned")
    if any(has_key(good, key) for good in scanned):
        return key
    is_good = any(has_key(good, key) for good in _keys(shown, "code"))
    return scanned[0] if is_good else None


# ---- Who is here


def _of(shown: EventOccurrence) -> ColumnElement[bool]:
    """An event with one date can have moved since."""
    day = day_key(shown)
    return and_(
        CheckIn.event_id == shown.event_id, CheckIn.day == day if day else true()
    )


def load_here(db: Session, shown: EventOccurrence) -> dict[int, datetime]:
    """{user id: since when}"""
    rows = db.execute(select(CheckIn.user_id, CheckIn.at).where(_of(shown)))
    return {user_id: at for user_id, at in rows}


def check_in(
    db: Session, shown: EventOccurrence, user_id: int, by_id: int | None = None
) -> datetime:
    """Since when they are here. `by_id`: who did it by hand."""
    here = load_here(db, shown)
    if user_id not in here:
        here[user_id] = datetime.now(timezone.utc)
        db.execute(
            insert(CheckIn)
            .values(
                event_id=shown.event_id,
                day=_day(shown),
                user_id=user_id,
                at=here[user_id],
                by_id=by_id,
            )
            .on_conflict_do_nothing()
        )
    return here[user_id]


def take_back(db: Session, shown: EventOccurrence, user_id: int) -> None:
    db.execute(delete(CheckIn).where(_of(shown), CheckIn.user_id == user_id))


def arrive(db: Session, shown: EventOccurrence, user_id: int) -> datetime | None:
    """Checks in someone who scanned the code, if they have a spot. For all others a host decides."""
    event = shown.event
    if user_id not in who_goes(db, event, _day(shown))[: event.spots]:
        return None
    return check_in(db, shown, user_id)
