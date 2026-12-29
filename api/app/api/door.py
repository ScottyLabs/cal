"""Checking people in at an event: the screen at the door, whoever scans its code, and a host by hand."""

import re
from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, g, jsonify
from sqlalchemy import exists, select

from app.api.events import find_shown
from app.api.guests import find_guests
from app.api.request import body, day_arg
from app.models.check_in import (
    arrive,
    check_in,
    door_key,
    is_open,
    load_here,
    scanned_key,
    take_back,
)
from app.models.event_page import find_date
from app.models.going import day_of, who_goes
from app.models.models import Admin, CheckIn, EventOccurrence, User
from app.models.user import get_user_by_email, short_name_of
from app.utils.auth import ANDREW_DOMAIN, current_user, me, public
from app.utils.date import parse_day

door_bp = Blueprint("door", __name__)

# How long the screen greets someone, and how many at once.
GREETED_FOR = timedelta(seconds=12)
MOST_GREETED = 4

NOT_OPEN = "Check-in is not open"
ANDREW_ID = r"[a-z][a-z0-9]{2,7}"


@door_bp.get("/events/<int:event_id>/door")
def get_door(event_id: int):
    """What the screen at the door shows for the date on `day` (YYYY-MM-DD), which asks every few seconds. `key`: for the link in the code, another one every few seconds, and null while check-in is not open. `here` of `signed_up`: whoever a host let in from the waitlist is in both. `names`: who just came, the latest first, and never in full, because anyone can read the screen."""
    db = g.db
    shown, in_line, left = find_guests(db, event_id, day_arg("day"))
    here = load_here(db, shown)
    came = {id_ for id_ in in_line + left if id_ in here}
    now = datetime.now(timezone.utc)
    just = [id_ for id_ in came if now - here[id_] < GREETED_FOR]
    just = sorted(just, key=lambda id_: here[id_], reverse=True)[:MOST_GREETED]
    users = {}
    if just:
        users = {user.id: user for user in db.query(User).filter(User.id.in_(just))}
    return jsonify(
        {
            "key": door_key(shown) if is_open(shown) else None,
            "here": len(came),
            "signed_up": len(came.union(in_line[: shown.event.spots])),
            "names": [
                {"name": short_name_of(users[id_]), "at": here[id_].isoformat()}
                for id_ in just
            ],
        }
    )


@door_bp.post("/events/<int:event_id>/door")
@public
def scan(event_id: int):
    """The caller scanned the code of {"day", "door"}, its key. `here`: since when they are checked in, which they are now if they have a spot. If not, they sign in or up with the `door` of the answer, which is good for longer, see put_going. It never goes into a link, so that it stays on their phone. 409: it is for another day. 410: the key is too old, or not one of ours."""
    db = g.db
    data = body()
    event = find_shown(db, event_id)
    if not event or not event.guest_list:
        abort(404, "Event not found")
    if not (day := parse_day(data.get("day"))):
        abort(400, "day must be a date")
    shown = find_date(event, day)
    if not shown or not is_open(shown):
        abort(409, NOT_OPEN)
    if not (door := scanned_key(shown, data.get("door"))):
        abort(410, "This code has expired")
    user = current_user()
    here = arrive(db, shown, user.id) if user else None
    db.commit()
    in_line = who_goes(db, event, day_of(shown.start_datetime, event.event_timezone))
    return jsonify(
        {
            "here": here and here.isoformat(),
            "door": None if here else door,
            "is_full": event.spots is not None and len(in_line) >= event.spots,
        }
    )


def _find_guest(db, event_id: int, user_id: int) -> EventOccurrence:
    shown, in_line, left = find_guests(db, event_id, day_arg("day"))
    if user_id not in in_line + left:
        abort(404, "They did not sign up")
    if not is_open(shown):
        abort(409, NOT_OPEN)
    return shown


def _is_from_a_typo(db, user: User, since: datetime) -> bool:
    """Whether this check-in made them, and nobody signed in with that Andrew ID or gave it anything since."""
    is_older = since - user.created_at > timedelta(minutes=1)
    if user.oidc_sub or is_older:
        return False
    return not any(
        db.scalar(select(exists().where(table.user_id == user.id)))
        for table in (Admin, CheckIn)
    )


@door_bp.put("/events/<int:event_id>/guests/<int:user_id>/here")
def put_here(event_id: int, user_id: int):
    """Checks in a guest by hand on `day`, also one on the waitlist."""
    db = g.db
    check_in(db, _find_guest(db, event_id, user_id), user_id, by_id=me().id)
    db.commit()
    return "", 204


@door_bp.post("/events/<int:event_id>/guests/here")
def add_here(event_id: int):
    """Checks in someone who did not sign up and has no phone that works, by their "andrew_id", on `day`. They are on the guest list then, and have no spot. The answer says who that is, because anyone can mistype: `has_account` is false for one that nobody signed in with, and delete_here() takes it back."""
    db = g.db
    andrew_id = body().get("andrew_id")
    if not isinstance(andrew_id, str) or not re.fullmatch(ANDREW_ID, andrew_id):
        abort(400, "andrew_id must be an Andrew ID")
    shown, _, _ = find_guests(db, event_id, day_arg("day"))
    if not is_open(shown):
        abort(409, NOT_OPEN)
    email = f"{andrew_id}@{ANDREW_DOMAIN}"
    user = get_user_by_email(db, email)
    if not user:
        user = User(email=email)
        db.add(user)
        db.flush()
    check_in(db, shown, user.id, by_id=me().id)
    db.commit()
    # Short, because it is said on the screen at the door.
    who = {"name": short_name_of(user), "has_account": user.oidc_sub is not None}
    return jsonify({"id": user.id, **who}), 201


@door_bp.delete("/events/<int:event_id>/guests/<int:user_id>/here")
def delete_here(event_id: int, user_id: int):
    """Someone who was only made by a typo at the door is gone with it."""
    db = g.db
    shown = _find_guest(db, event_id, user_id)
    since = load_here(db, shown).get(user_id)
    take_back(db, shown, user_id)
    user = db.get_one(User, user_id)
    if since and _is_from_a_typo(db, user, since):
        db.delete(user)
    db.commit()
    return "", 204
