"""Who signed up for an event, for the people who hold it."""

from datetime import date, datetime, timezone

from flask import Blueprint, abort, g, jsonify

from app.api.events import find_shown
from app.api.request import body, day_arg, message_of
from app.models.check_in import load_here, take_back
from app.models.event_page import find_date
from app.models.going import day_of, go_every_time, go_on_day, who_goes
from app.models.limits import count_message
from app.models.models import Event, EventOccurrence, User
from app.models.questions import NAMED_FOR, load_said
from app.models.schedule import current_schedule
from app.models.update import WRITTEN_TO
from app.models.user import name_of
from app.services.email import is_on
from app.services.updates import (
    forget,
    load_lines,
    tell_guests,
    tell_line,
    tell_removed,
)
from app.utils.auth import me, runs_event
from app.utils.date import parse_day

guests_bp = Blueprint("guests", __name__)

MAX_GUEST_MESSAGE = 2000


def find_guests(
    db, event_id: int, day: date | None, lock: bool = False
) -> tuple[EventOccurrence, list[int], list[int]]:
    """The date, who signed up for it in the order they did, and whoever came and does not go to it any more, as someone who left the series. Only for the people who hold it, so not for site admins."""
    event = find_shown(db, event_id) or abort(404, "Event not found")
    if not runs_event(db, event):
        abort(403)
    if not event.guest_list:
        abort(404, "The event has no guest list")
    if lock:
        db.refresh(event, with_for_update={"of": Event})
    shown = find_date(event, day)
    if not shown:
        abort(404, "The event is not on that day")
    day = day_of(shown.start_datetime, event.event_timezone)
    in_line = who_goes(db, event, day)
    left = load_here(db, shown).keys() - set(in_line)
    return shown, in_line, sorted(left)


@guests_bp.get("/events/<int:event_id>/guests")
def get_guests(event_id: int):
    """Who signed up for the next date of an event, or for the one on `day` (YYYY-MM-DD), in the order they did. `waiting`: all spots were taken. `has_email`: whether they can answer a message by email, see write_to_guests. `answers`: in the order of the `questions`, null where someone said nothing. `here`: when they were checked in. Once the date is over for NAMED_FOR, `guests` is null and there are only `counts`: how many signed up, waited and came, and out of how many."""
    db = g.db
    shown, in_line, left = find_guests(db, event_id, day_arg("day"))
    event = shown.event
    users = {
        user.id: user for user in db.query(User).filter(User.id.in_(in_line + left))
    }
    day = day_of(shown.start_datetime, event.event_timezone)
    questions = event.questions or []
    said = load_said(db, event, day) if questions else {}
    here = load_here(db, shown)
    if shown.end_datetime < datetime.now(timezone.utc) - NAMED_FOR:
        coming = {*in_line[: event.spots], *left}
        counts = {
            "signed_up": len(coming),
            "waiting": len(in_line[event.spots :]) if event.spots else 0,
            "here": len(here),
            "of": len(coming | here.keys()),
        }
        nothing = {"has_email": False, "questions": [], "guests": None}
        return jsonify({"day": day.isoformat(), **nothing, "counts": counts})
    return jsonify(
        {
            "day": day.isoformat(),
            "has_email": is_on(),
            "questions": questions,
            "guests": [
                {
                    "id": id_,
                    "name": name_of(users[id_]),
                    "email": users[id_].email,
                    "waiting": id_ not in left
                    and event.spots is not None
                    and place >= event.spots,
                    "answers": [said.get(id_, {}).get(q["id"]) for q in questions],
                    "here": here[id_].isoformat() if id_ in here else None,
                }
                for place, id_ in enumerate(in_line + left)
            ],
        }
    )


@guests_bp.delete("/events/<int:event_id>/guests/<int:user_id>")
def remove_guest(event_id: int, user_id: int):
    """Takes someone off the list for the date on `day`, who hears of it. Whoever is next in line gets the spot. They can sign up again."""
    db = g.db
    shown, in_line, left = find_guests(db, event_id, day_arg("day"), lock=True)
    if user_id not in in_line + left:
        abort(404, "They did not sign up")
    event, user = shown.event, db.get_one(User, user_id)
    lines = load_lines(db, [event] if event.spots else [])
    take_back(db, shown, user_id)
    if user_id in in_line:
        schedule = current_schedule(db, user)
        day = day_of(shown.start_datetime, event.event_timezone)
        if event.recurrence_rules:
            go_on_day(db, schedule, event, day, False)
        else:
            go_every_time(db, schedule, event, False)
        db.flush()
        forget(db, event, day, user_id)
        if shown.over_at > datetime.now(timezone.utc):
            tell_removed(db, shown, user_id, me())
        tell_line(db, lines, load_lines(db, [event] if event.spots else []), me())
    db.commit()
    return "", 204


@guests_bp.post("/events/<int:event_id>/guests/message")
def write_to_guests(event_id: int):
    """Sends {"day", "message"} to everyone who has a spot on that day, and with `waiting` to the waitlist too. Once it is over, for WRITTEN_TO, to those who came, if anyone was checked in. With `can_reply` they can answer the email that they get, and then see the address of the caller."""
    db = g.db
    data = body()
    message = message_of(data, MAX_GUEST_MESSAGE)
    if not message:
        abort(400, "Missing message")
    for name in ("waiting", "can_reply"):
        if not isinstance(data.get(name, False), bool):
            abort(400, f"{name} must be true or false")
    if not (day := parse_day(data.get("day"))):
        abort(400, "day must be a date")
    # One after the other, or two at once would both be the last one of the day.
    shown, in_line, _ = find_guests(db, event_id, day, lock=True)
    event, now = shown.event, datetime.now(timezone.utc)
    if shown.over_at < now - WRITTEN_TO:
        abort(409, "This event was more than two weeks ago")
    count_message(db, event)
    to = in_line if data.get("waiting") else in_line[: event.spots]
    if shown.over_at < now:
        to = list(load_here(db, shown)) or to
    to = [id_ for id_ in to if id_ != me().id]
    if not to:
        abort(409, "Nobody signed up yet")
    tell_guests(db, shown, to, me(), message, data.get("can_reply", False))
    db.commit()
    return jsonify({"sent": len(to)})
