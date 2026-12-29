"""Who was there: guests who scanned the code on the screen at the door, and those whom a host checked in by hand."""

import time
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone

from flask import current_app
from itsdangerous import Signer
from sqlalchemy import ColumnElement, and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.going import day_key, day_of, load_answers, who_goes
from app.models.models import CheckIn, EventOccurrence
from app.utils.auth import has_key

# Before it starts and after it ends.
AROUND = timedelta(hours=2)
# How many seconds each key is the newest, and how many of them are good. The code on the screen is good for long enough to scan it and load the page, but not to send a photo around. Whoever scanned it in time has longer, to sign in or up first.
GOOD = {"code": (10, 3), "scanned": (60, 10)}


def opens_at(shown: EventOccurrence) -> datetime:
    return shown.start_datetime - AROUND


def is_open(shown: EventOccurrence) -> bool:
    """Whether people can be checked in now."""
    now = datetime.now(timezone.utc)
    return opens_at(shown) <= now <= shown.over_at + AROUND


def _day(shown: EventOccurrence):
    return day_of(shown.start_datetime, shown.event.event_timezone)


# ---- The key in the code


def _now() -> float:
    return time.time()


def _keys(shown: EventOccurrence, kind: str) -> list[str]:
    """Those that are good now, the newest first. Nothing has to be stored for them."""
    signer = Signer(current_app.config["SECRET_KEY"], salt="door")
    about = f"{kind}/{shown.event_id}/{_day(shown)}"
    seconds, number = GOOD[kind]
    newest = int(_now() // seconds)
    return [
        signer.get_signature(f"{about}/{newest - ago}").decode()
        for ago in range(number)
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
    return and_(CheckIn.event_id == shown.event_id, CheckIn.day == _day(shown))


def load_here(db: Session, shown: EventOccurrence) -> dict[int, datetime]:
    """{user id: since when}"""
    rows = db.execute(select(CheckIn.user_id, CheckIn.at).where(_of(shown)))
    return {user_id: at for user_id, at in rows}


def attendance(
    db: Session, dates: Iterable[EventOccurrence]
) -> dict[tuple[int, date], dict[str, int]]:
    """How many were there, by event and day: {"came": 34} where someone was checked in, or else {"going": 40}."""
    dates = list(dates)
    ids = {shown.event_id for shown in dates}
    came = {
        (event_id, day): count
        for event_id, day, count in db.execute(
            select(CheckIn.event_id, CheckIn.day, func.count())
            .where(CheckIn.event_id.in_(ids))
            .group_by(CheckIn.event_id, CheckIn.day)
        )
    }
    in_line = load_answers(db, ids)
    found = {}
    for shown in dates:
        key = shown.event_id, _day(shown)
        if key in came:
            found[key] = {"came": came[key]}
        else:
            people = len(in_line(shown.event_id, day_key(shown)))
            found[key] = {"going": min(people, shown.event.spots or people)}
    return found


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
