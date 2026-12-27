"""One event: its page, and what the people who run its host do with it."""

import re
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any

from flask import Blueprint, Response, abort, g, jsonify, request
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from app.api.request import body, day_arg, for_a_while, jpeg_body
from app.models.cancellation import find_canceled, remember_canceled
from app.models.enums import FrequencyType
from app.models.event_occurrence import Move, build_occurrences
from app.models.event_page import event_page, find_date
from app.models.going import anyone_goes, day_of, who_goes
from app.models.models import (
    CalendarSource,
    Category,
    Event,
    EventOccurrence,
    EventPicture,
    Organization,
    RecurrenceRule,
    User,
)
from app.models.organization import default_category_id, own_host
from app.models.picture import picture_path
from app.models.recurrence_rule import (
    move_recurrence,
    recurrence_rule_to_dict,
    save_recurrence_rule,
)
from app.models.schedule_sections import SOC_SOURCE_URL
from app.models.user import name_of
from app.services.event_emails import tell_canceled, tell_moved
from app.services.save_events import keep_going
from app.utils.auth import (
    can_edit_category,
    current_user,
    is_org_member,
    me,
    public,
    runs_category,
)
from app.utils.date import (
    TIMEZONES,
    ensure_aware_datetime,
    infer_semester_from_datetime,
)

events_bp = Blueprint("events", __name__)

# What an import knows nothing of.
ONLY_HERE = {
    "guest_list",
    "spots",
    "signup_closes",
    "signup_url",
    "is_listed",
    "poster",
}
# What a person writes. The form sends others back unchanged, and those are skipped.
FIELDS = ONLY_HERE | {
    "title",
    "description",
    "start_datetime",
    "end_datetime",
    "is_all_day",
    "event_timezone",
    "location",
    "category_id",
}
REQUIRED = ("title", "start_datetime", "end_datetime", "event_timezone", "location")
MAX_LENGTHS = {"title": 200, "location": 200, "description": 5000, "signup_url": 500}
MAX_MESSAGE = 500
PATTERN = ("count", "until", "by_day", "by_month_day", "by_month")
MAX_TIMES = 200
MAX_SPOTS = 2000
MAX_AGE = timedelta(days=5 * 365)
OWN_EVENTS_PER_DAY = 10
# As many as the web app can draw: utils/poster.ts.
POSTERS = 32
# The web app makes them smaller before it sends them.
MAX_PICTURE = 700_000


# ---- What someone wrote


def _checked(data: dict) -> dict[str, Any]:
    """The FIELDS in it, ready for the database."""
    fields = {key: value for key, value in data.items() if key in FIELDS}
    for name, value in fields.items():
        if value is None:
            if not Event.__table__.columns[name].nullable:
                abort(400, f"{name} cannot be null")
        elif name in MAX_LENGTHS:
            if not isinstance(value, str):
                abort(400, f"{name} must be text")
            if len(value) > MAX_LENGTHS[name]:
                abort(400, f"{name} can have at most {MAX_LENGTHS[name]} characters")
            if name == "signup_url" and not re.fullmatch(r"https?://[^\s<>\"]+", value):
                abort(400, "signup_url must be a link")
        elif name in ("is_all_day", "guest_list", "is_listed"):
            if not isinstance(value, bool):
                abort(400, f"{name} must be true or false")
        elif name == "poster":
            if type(value) is not int or not 0 <= value < POSTERS:
                abort(400, f"poster must be a number below {POSTERS}")
        elif name == "spots":
            if type(value) is not int or not 1 <= value <= MAX_SPOTS:
                abort(400, f"spots must be a number from 1 to {MAX_SPOTS}")
        else:
            try:
                if name in ("start_datetime", "end_datetime", "signup_closes"):
                    fields[name] = ensure_aware_datetime(value)
                elif name == "event_timezone":
                    if value not in TIMEZONES:
                        raise ValueError
                else:
                    fields[name] = int(value)
            except (AttributeError, KeyError, TypeError, ValueError):
                abort(400, f"Invalid {name}")
    if fields.get("title") == "":
        abort(400, "An event needs a title")
    return fields


def _message(data: dict) -> str | None:
    """What the host tells the people who go, in the email about a change."""
    message = data.get("message")
    if message is None:
        return None
    if not isinstance(message, str) or len(message) > MAX_MESSAGE:
        abort(400, f"message must be text of at most {MAX_MESSAGE} characters")
    return message.strip() or None


def _check_signup(event: Event) -> None:
    if not event.guest_list and (event.spots or event.signup_closes):
        abort(400, "spots and signup_closes need a guest_list")
    if event.guest_list and event.signup_url:
        abort(400, "People sign up here or at signup_url, not both")
    closes = event.signup_closes
    if closes and abs(event.start_datetime - closes) > timedelta(days=366):
        abort(400, "signup_closes must be within a year of the event")


def _is_pattern(repeats: dict) -> bool:
    """Whether it has days that exist. The search for a February 30 only ends in the year 9999."""
    frequency, by_day = repeats["frequency"], repeats.get("by_day")
    month: Any = repeats.get("by_month")
    day: Any = repeats.get("by_month_day")
    if by_day is not None:
        if day or month or not isinstance(by_day, list) or not by_day:
            return False
        days = {"WEEKLY": r"%s", "MONTHLY": r"(-1|[1-4])%s"}.get(frequency)
        return days is not None and all(
            re.fullmatch(days % "(MO|TU|WE|TH|FR|SA|SU)", str(code)) for code in by_day
        )
    if month is None and day is None:
        return True
    if frequency == "MONTHLY":
        return month is None and type(day) is int and 1 <= day <= 31
    if frequency != "YEARLY":
        return False
    try:
        # A leap year, for February 29.
        date(2024, month, day)
    except (TypeError, ValueError):
        return False
    return True


def _check_repeats(repeats, start: datetime) -> None:
    if not isinstance(repeats, dict) or (
        repeats.get("frequency") not in FrequencyType.__members__
    ):
        abort(400, "Invalid recurrence frequency")
    interval, until = repeats.get("interval"), repeats.get("until")
    if not (interval is None or type(interval) is int and 1 <= interval <= 366):
        abort(400, "interval must be a number from 1 to 366")
    if not _is_pattern(repeats):
        abort(400, "An event cannot repeat in that way")
    try:
        ensure_aware_datetime(until or "2000-01-01")
    except (AttributeError, TypeError, ValueError):
        abort(400, "Invalid until")
    count = repeats.get("count")
    if count is not None and not (isinstance(count, int) and 1 <= count <= MAX_TIMES):
        abort(400, f"An event can repeat 1 to {MAX_TIMES} times")
    _check_first_date(start)


def _check_first_date(start: datetime) -> None:
    # Each date of an event that repeats is stored.
    if start < datetime.now(timezone.utc) - MAX_AGE:
        abort(400, "An event that repeats cannot start more than 5 years ago")


def _check_category(db, org_id: int, category_id: int) -> None:
    """It has to be one of the host, and one that the person may edit."""
    category = db.get(Category, category_id)
    if not category or category.org_id != org_id:
        abort(400, "Category does not belong to that org")
    if not can_edit_category(db, org_id, category_id):
        abort(403)


def _where(db, data: dict) -> tuple[int, int]:
    """The host and category of a new event. Without a host the person holds it under their own name, without a category it goes into the first one."""
    org_id, category_id = data.get("org_id"), data.get("category_id")
    if org_id is None and category_id is None:
        org_id = own_host(db, me()).id
    try:
        org_id = int(org_id or "")
        category_id = category_id if category_id is None else int(category_id)
    except (TypeError, ValueError):
        abort(400, "org_id and category_id must be integers")
    if category_id is None:
        if not is_org_member(db, org_id):
            abort(403)
        if not db.get(Organization, org_id):
            abort(404, "Organization not found")
        category_id = default_category_id(db, org_id, me())
    _check_category(db, org_id, category_id)
    return org_id, category_id


def _check_enough_today(db, host: Organization) -> None:
    """Someone can add a few events of their own a day."""
    if host.type != "PERSON":
        return
    recent = db.query(Event).filter(
        Event.org_id == host.id,
        Event.created_at > datetime.now(timezone.utc) - timedelta(days=1),
    )
    if recent.count() >= OWN_EVENTS_PER_DAY:
        abort(429, f"You can add {OWN_EVENTS_PER_DAY} events of your own a day")


def _save_repeats(db, event: Event, rule: RecurrenceRule, repeats: dict) -> None:
    save_recurrence_rule(
        db,
        rule,
        frequency=repeats["frequency"],
        interval=repeats.get("interval") or 1,
        start_datetime=event.start_datetime,
        **{name: repeats.get(name) for name in PATTERN},
    )


def _flush(db) -> None:
    try:
        db.flush()
    except IntegrityError as error:
        if "events_unique_soc" not in str(error.orig):
            raise
        db.rollback()
        abort(409, "This event already exists")


def _build_dates(db, event: Event) -> list[Move]:
    _flush(db)
    moves = build_occurrences(db, [event.id])
    if not db.query(EventOccurrence.id).filter_by(event_id=event.id).first():
        abort(400, "The event would have no dates")
    return moves


# ---- The routes


@events_bp.post("/events")
def create_event():
    """The FIELDS, with `org_id` for a host and `repeats` for a pattern."""
    db = g.db
    data = body()
    org_id, category_id = _where(db, data)
    host = db.get(Organization, org_id)
    _check_enough_today(db, host)

    if missing := [name for name in REQUIRED if data.get(name) is None]:
        abort(400, f"Missing required fields: {', '.join(missing)}")
    fields: dict[str, Any] = {"is_all_day": False, **_checked(data)}
    fields["category_id"] = category_id
    start = fields["start_datetime"]
    if fields["end_datetime"] < start:
        abort(400, "end_datetime is before start_datetime")
    repeats = data.get("repeats")
    if repeats is not None:
        _check_repeats(repeats, start)

    event = Event(
        **fields,
        org_id=org_id,
        semester=infer_semester_from_datetime(start),
        # Courses and departments post academic events.
        event_type="CLUB" if host.type in ("CLUB", "PERSON") else "ACADEMIC",
        user_edited=[me().id],
    )
    _check_signup(event)
    db.add(event)
    _flush(db)
    if repeats:
        _save_repeats(db, event, RecurrenceRule(event_id=event.id), repeats)
    _build_dates(db, event)
    db.commit()
    return jsonify({"event_id": event.id}), 201


@events_bp.get("/events/<int:event_id>")
def get_event(event_id: int):
    """The event as it is edited, for the people who can"""
    db = g.db
    event = _find_edited(db, event_id)
    rule = db.query(RecurrenceRule).filter_by(event_id=event_id).first()
    return jsonify(
        {
            **event.as_dict(),
            "picture": picture_path(event_id, event.picture),
            "org": event.org.name,
            "org_type": event.org.type,
            "recurrence_rule": rule and recurrence_rule_to_dict(rule),
        }
    )


@events_bp.patch("/events/<int:event_id>")
def update_event(event_id: int):
    """Any of the FIELDS, and `repeats`: a pattern, or null for an event that no longer repeats. When it moves, everyone who goes gets an email, with the `message`."""
    db = g.db
    data = body()
    message = _message(data)
    # The lock keeps someone from going while a guest list is turned on.
    event = _find_edited(db, event_id, lock=True)

    before = event.as_dict()
    fields = {
        name: value
        for name, value in _checked(data).items()
        # An empty description is the same as none.
        if (value or None if name == "description" else value) != before[name]
    }
    if "category_id" in fields:
        _check_category(db, event.org_id, fields["category_id"])
    if fields.get("guest_list") and anyone_goes(db, event):
        abort(409, "People already go, and were not told of a guest list")
    is_own = event.source_url is None and event.calendar_source_id is None
    if not event.recurrence_rules and (
        "title" in fields
        or fields.get("guest_list")
        or fields.get("is_listed") is False
        or data.get("repeats")
    ):
        keep_going(db, event)
    for name, value in fields.items():
        setattr(event, name, value)
    if event.end_datetime < event.start_datetime:
        abort(400, "end_datetime is before start_datetime")
    _check_signup(event)

    rule = db.query(RecurrenceRule).filter_by(event_id=event_id).first()
    repeats = data.get("repeats")
    if rule and "repeats" in data and repeats is None:
        # The database deletes the exceptions of the rule with it.
        db.query(RecurrenceRule).filter_by(event_id=event_id).delete()
    elif rule:
        if "start_datetime" in fields:
            _check_first_date(event.start_datetime)
        move_recurrence(db, rule, before, event)
    if repeats is not None:
        _check_repeats(repeats, event.start_datetime)
        _save_repeats(db, event, rule or RecurrenceRule(event_id=event_id), repeats)

    # An import leaves alone what a person has edited.
    if is_own or fields.keys() - ONLY_HERE or "repeats" in data:
        event.user_edited = sorted({*(event.user_edited or []), me().id})
    event.last_updated_at = datetime.now(timezone.utc)
    moves = _build_dates(db, event)
    tell_moved(db, [event_id], moves, me(), message)
    db.commit()
    return jsonify(event.as_dict())


@events_bp.delete("/events/<int:event_id>")
def delete_event(event_id: int):
    """Everyone who goes gets an email, with the `message` if the body has one."""
    db = g.db
    message = _message(body()) if request.content_length else None
    _find_edited(db, event_id)
    canceled = remember_canceled(db, [event_id])
    # The database deletes everything about it.
    db.query(Event).filter_by(id=event_id).delete()
    tell_canceled(db, canceled, me(), message)
    db.commit()
    return "", 204


def _find_edited(db, event_id: int, lock: bool = False) -> Event:
    """One that the caller can change. Classes are the same as in the Schedule of Classes, which every page of a course relies on."""
    event = db.get(Event, event_id, with_for_update=lock or None)
    if not event:
        abort(404, "Event not found")
    if not can_edit_category(db, event.org_id, event.category_id):
        abort(403)
    if event.source_url == SOC_SOURCE_URL:
        abort(400, "Classes come from the Schedule of Classes")
    return event


@events_bp.put("/events/<int:event_id>/picture")
def put_picture(event_id: int):
    """Its poster, as a JPEG in the body. `paper` is the color of its edge, for what is around it. An import leaves it alone."""
    db = g.db
    event = _find_edited(db, event_id)
    paper = request.args.get("paper", "")
    if not re.fullmatch(r"[0-9a-f]{6}", paper):
        abort(400, "paper must be a color, like 1b3a2f")
    jpeg = jpeg_body(MAX_PICTURE)
    db.merge(EventPicture(event_id=event_id, jpeg=jpeg))
    event.picture = f"{paper}-{secrets.token_urlsafe(6)}"
    db.commit()
    return jsonify({"picture": picture_path(event_id, event.picture)})


@events_bp.delete("/events/<int:event_id>/picture")
def delete_picture(event_id: int):
    db = g.db
    event = _find_edited(db, event_id)
    event.picture = None
    db.query(EventPicture).filter_by(event_id=event_id).delete()
    db.commit()
    return "", 204


@events_bp.get("/pictures/<int:event_id>/<picture>")
@public
def get_picture(event_id: int, picture: str):
    jpeg = g.db.scalar(
        select(EventPicture.jpeg)
        .join(Event, Event.id == EventPicture.event_id)
        .where(Event.id == event_id, Event.picture == picture)
    )
    if not jpeg:
        abort(404, "Picture not found")
    response = for_a_while(Response(jpeg, mimetype="image/jpeg"), 365 * 24 * 3600)
    # It is only ever a picture, whatever is in it.
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = "default-src 'none'"
    return response


def _find_shown(db, event_id: int) -> Event:
    """An event that is on the calendar: one from a calendar that was switched off is not."""
    event = (
        db.query(Event)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            Event.id == event_id,
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
        )
        .one_or_none()
    )
    if not event:
        abort(404, "Event not found")
    return event


@events_bp.get("/events/<int:event_id>/page")
@public
def get_event_page(event_id: int):
    """Everything the page of an event says, about its next date or the one on `day` (YYYY-MM-DD). For a class section, only its course: {"class_of": "15-122"}."""
    db = g.db
    day = day_arg("day")
    if not g.db.get(Event, event_id) and (canceled := find_canceled(g.db, event_id)):
        return jsonify(canceled)
    event = _find_shown(db, event_id)
    if event.source_url == SOC_SOURCE_URL:
        return jsonify({"class_of": event.org.name.split(" ")[0]})
    shown = find_date(event, day)
    if not shown:
        abort(404, "The event is not on that day")
    user = current_user()
    can_edit = user is not None and can_edit_category(
        db, event.org_id, event.category_id
    )
    runs = runs_category(db, event.org_id, event.category_id)
    return jsonify(event_page(db, event, shown, user, can_edit, runs))


@events_bp.get("/events/<int:event_id>/guests")
def get_guests(event_id: int):
    """Who signed up for the next date of an event, or for the one on `day` (YYYY-MM-DD), in the order they did. `waiting`: all spots were taken. Only for the people who run its host, so not for site admins."""
    db = g.db
    day = day_arg("day")
    event = _find_shown(db, event_id)
    if not runs_category(db, event.org_id, event.category_id):
        abort(403)
    if not event.guest_list:
        abort(404, "The event has no guest list")
    shown = find_date(event, day)
    if not shown:
        abort(404, "The event is not on that day")
    day = day_of(shown.start_datetime, event.event_timezone)
    in_line = who_goes(db, event, day)
    users = {user.id: user for user in db.query(User).filter(User.id.in_(in_line))}
    return jsonify(
        {
            "day": day.isoformat(),
            "guests": [
                {
                    "name": name_of(users[id_]),
                    "email": users[id_].email,
                    "waiting": event.spots is not None and place >= event.spots,
                }
                for place, id_ in enumerate(in_line)
            ],
        }
    )
