"""One event: its page, and what the people who run its host do with it."""

import re
from datetime import datetime, timezone
from typing import Any

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy.orm import joinedload

from app.api.request import body, day_arg, jpeg_body, message_of
from app.emails.words import google_url
from app.models.cancellation import find_canceled
from app.models.claim import with_managed
from app.models.days_off import skips_days_off
from app.models.event_dates import (
    as_of,
    find_later,
)
from app.models.event_page import (
    all_dates,
    event_page,
    find_date,
    second_to_dict,
)
from app.models.goes_on import family, find_next
from app.models.going import (
    day_key,
    go_as_host,
    load_answers,
)
from app.models.hosts import hosts_of
from app.models.limits import count_message
from app.models.models import (
    Event,
    EventHost,
    EventOccurrence,
    EventPicture,
    Organization,
)
from app.models.organization import count_followers
from app.models.picture import new_secret, picture_path, poster_of
from app.models.recurrence_rule import (
    recurrence_rule_to_dict,
)
from app.services.calendar_file import calendar_file
from app.services.email import is_on
from app.services.event_fields import REQUIRED, check_repeats, checked
from app.services.hosting import (
    Dates,
    add_event,
    can_move_host,
    cancel_event,
    change_event,
    where,
)
from app.utils.auth import (
    can_answer_for,
    can_edit_event,
    can_open,
    current_user,
    is_site_admin,
    me,
    public,
    runs_category,
    runs_event,
)
from app.utils.date import (
    parse_day,
)

events_bp = Blueprint("events", __name__)


@events_bp.post("/events")
def create_event():
    """The FIELDS, with `org_id` for a host and `repeats` for a pattern."""
    db = g.db
    data = body()
    org_id, category_id = where(db, data)
    host = db.get(Organization, org_id)

    if missing := [name for name in REQUIRED if data.get(name) is None]:
        abort(400, f"Missing required fields: {', '.join(missing)}")
    fields: dict[str, Any] = {"is_all_day": False, **checked(data)}
    fields["category_id"] = category_id
    repeats = data.get("repeats")
    if repeats is not None:
        check_repeats(repeats, fields["start_datetime"])

    event = add_event(db, host, fields, repeats)
    # Not a site admin who adds it for them.
    if host.type != "PERSON" and runs_event(db, event):
        go_as_host(db, me().id, event)
    db.commit()
    # Who has it on their calendar from now on, so that the host knows what is left to do.
    followers = 0
    if host.type != "PERSON" and event.is_listed:
        followers = count_followers(db, host.id)
    made = {"event_id": event.id, "key": event.key, "followers": followers}
    return jsonify(made), 201


def _dates_arg(db, event: Event, data: dict) -> Dates | None:
    """What `dates` in the body means: {"from": "2027-01-22", "only": true} for that date, or without `only` for it and all later ones. Nothing for the whole event, which an event with one date always is."""
    dates = data.get("dates")
    if dates is None:
        return None
    if (
        not isinstance(dates, dict)
        or not (day := parse_day(dates.get("from")))
        or not isinstance(dates.get("only"), bool)
    ):
        abort(400, "dates must have a day in from, and true or false in only")
    if not event.recurrence_rules:
        return None
    shown = find_date(event, day)
    if not shown:
        abort(404, "The event is not on that day")
    return shown, dates["only"]


@events_bp.get("/events/<int:event_id>")
def get_event(event_id: int):
    """The event as it is edited, for the people who can. With a `day` (YYYY-MM-DD) one that repeats is as on that date, and as if it was the first. `tells`: how many people hear of a change to this date, or to it and all later ones, and whether by email too. `can_move`: whether it can get another host."""
    db = g.db
    event = find_edited(db, event_id)
    shown = find_date(event, day_arg("day"))
    if not shown:
        abort(404, "The event is not on that day")
    second = event.second
    rule = event.recurrence_rules[0] if event.recurrence_rules else None
    fields: dict[str, Any] = {
        **event.as_dict(),
        "recurrence_rule": rule and recurrence_rule_to_dict(rule),
    }
    if rule and request.args.get("day"):
        fields = as_of(event, shown)
    if pattern := fields["recurrence_rule"]:
        pattern["skips_days_off"] = skips_days_off(event)
    return jsonify(
        {
            **fields,
            "poster": poster_of(fields["title"], event.title, event.poster),
            "picture": picture_path(event_id, event.picture),
            "org": event.org.name,
            "org_type": event.org.type,
            "cohost": second and {**second_to_dict(second), "agreed": second.agreed},
            "tells": _count_told(db, event, shown),
            "can_move": can_move_host(db, event),
        }
    )


def _count_told(db, event: Event, shown: EventOccurrence) -> dict[str, int]:
    """Everyone who goes or waits, but the person who asks, for this date and for all from it on, and whether they also get an email."""
    now = datetime.now(timezone.utc)
    series = family(db, event)
    in_line = load_answers(db, [each.id for each in series], with_hosts=True)
    later: set[int] = set()
    on_date: set[int] = set()
    for date_ in (date_ for each in series for date_ in each.event_occurrences):
        if date_.over_at < now or date_.start_datetime < shown.start_datetime:
            continue
        people = set(in_line(date_.event_id, day_key(date_)))
        later |= people
        if date_.id == shown.id:
            on_date = people
    return {
        "date": len(on_date - {me().id}),
        "later": len(later - {me().id}),
        "by_email": is_on(),
    }


@events_bp.patch("/events/<int:event_id>")
def update_event(event_id: int):
    """Any of the FIELDS, and `repeats`: a pattern, or null for an event that no longer repeats. `org_id`: another host, or null for the caller, see can_move_host. With `skips_days_off` it leaves out breaks and holidays.

    `dates` says for which dates, see _dates_arg, and the times are then those of that date. From one date on, the series ends the day before and another one starts there: the answer has its id. What is the same for every date, such as the number of spots, is changed for the whole event.

    When it moves, or loses dates, everyone who goes hears of it, with the `message`.
    """
    db = g.db
    data = body()
    message = message_of(data)
    # The lock keeps someone from going while a guest list is turned on.
    event = find_edited(db, event_id, lock=True)
    if message:
        count_message(db, event, "Save without a message.")
    event = change_event(db, event, _dates_arg(db, event, data), data, message)
    db.commit()
    return jsonify(event.as_dict())


@events_bp.delete("/events/<int:event_id>")
def delete_event(event_id: int):
    """All of it, or with `dates` in the body only those, see _dates_arg. Everyone who goes keeps them as canceled and hears of it, with the `message`. What nobody goes to is gone. No import brings back what was canceled, or what it had added itself."""
    db = g.db
    data = body() if request.content_length else {}
    message = message_of(data)
    event = find_edited(db, event_id, lock=True)
    if message:
        count_message(db, event, "Cancel without a message.")
    cancel_event(db, event, _dates_arg(db, event, data), message)
    db.commit()
    return "", 204


def find_edited(db, event_id: int, lock: bool = False) -> Event:
    """One that the caller can change. Classes and final exams are the same as in the lists of the university, which every page of a course relies on."""
    event = db.get(Event, event_id, with_for_update=lock or None)
    if not event or not can_open(db, event, None):
        abort(404, "Event not found")
    if not can_edit_event(db, event):
        abort(403)
    if event.is_class:
        abort(
            400,
            "Classes come from the Schedule of Classes, and final exams from the university",
        )
    return event


@events_bp.put("/events/<int:event_id>/picture")
def put_picture(event_id: int):
    """Its poster, as a JPEG in the body. `paper` is the color of its edge, for what is around it. An import leaves it alone."""
    db = g.db
    event = find_edited(db, event_id)
    paper = request.args.get("paper", "")
    if not re.fullmatch(r"[0-9a-f]{6}", paper):
        abort(400, "paper must be a color, like 1b3a2f")
    jpeg = jpeg_body()
    db.merge(EventPicture(event_id=event_id, jpeg=jpeg))
    event.picture = f"{paper}-{new_secret()}"
    db.commit()
    return jsonify({"picture": picture_path(event_id, event.picture)})


@events_bp.delete("/events/<int:event_id>/picture")
def delete_picture(event_id: int):
    db = g.db
    event = find_edited(db, event_id)
    event.picture = None
    db.query(EventPicture).filter_by(event_id=event_id).delete()
    db.commit()
    return "", 204


def key_arg() -> str | None:
    """From the link of an event that is not listed: "5f0c2a9b13de8a40" of "/events/47-5f0c2a9b13de8a40"."""
    return request.args.get("key")


def find_shown(db, event_id: int) -> Event | None:
    """An event with what its page needs, if there is one. One that is not listed is not shown without the `key` in the address, see can_open."""
    event = db.get(
        Event,
        event_id,
        options=[
            joinedload(Event.org).options(with_managed()),
            joinedload(Event.second).joinedload(EventHost.org).options(with_managed()),
            joinedload(Event.recurrence_rules),
        ],
    )
    if event and not can_open(db, event, key_arg()):
        abort(404, "Event not found")
    return event


@events_bp.get("/events/<int:event_id>/page")
@public
def get_event_page(event_id: int):
    """Everything the page of an event says, about its next date or the one on `day` (YYYY-MM-DD). When a host changed it from some date on, a link from before leads to the series that goes on. For a class section or a final exam, only its course: {"class_of": "15-122"}. For a date that was canceled, only that, see find_canceled."""
    db = g.db
    day = day_arg("day")
    event, canceled = find_shown(db, event_id), None
    if not event and day:
        canceled = find_canceled(db, [event_id], day, key_arg())
    if not event and not canceled and (next_id := find_next(db, event_id)):
        event = find_shown(db, next_id)
    if not event:
        canceled = canceled or find_canceled(db, [event_id], day, key_arg(), True)
        return jsonify(canceled) if canceled else abort(404, "Event not found")
    if event.is_class:
        return jsonify({"class_of": event.org.name.split(" ")[0]})
    dates = all_dates(db, event)
    shown = find_date(event, day)
    if not shown or (not day and shown.over_at < datetime.now(timezone.utc)):
        series = family(db, event)
        ids = {each.id for each in series} | {event.follows_id or event.id}
        if day and (canceled := find_canceled(db, ids, day, event.key)):
            return jsonify(canceled)
        if later := find_later(series, day):
            event, shown = later
            dates = all_dates(db, event)
    if not shown:
        abort(404, "The event is not on that day")
    runs = runs_event(db, event)
    can_edit = runs or is_site_admin()
    user = current_user()
    page = event_page(db, event, dates, shown, user, can_edit, runs)
    return jsonify(
        {
            **page,
            "managed_by": [host.name for host in hosts_of(event) if host.is_managed],
            "asked": _asked_host(db, event, can_edit),
            "tells": _count_told(db, event, shown) if can_edit else None,
            "google_url": google_url(shown),
            # They run only the second host, and can stop to hold it.
            "is_cohost": runs
            and not runs_category(db, event.org_id, event.category_id),
        }
    )


@events_bp.get("/events/<int:event_id>/calendar.ics")
@public
def get_event_file(event_id: int):
    """One date for other calendar apps: the next one, or that on `day`."""
    event = find_shown(g.db, event_id)
    shown = event and not event.is_class and find_date(event, day_arg("day"))
    if not shown:
        abort(404, "Event not found")
    return calendar_file([shown], with_meetings=False).to_ical(), {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="event.ics"',
    }


def _asked_host(db, event: Event, can_edit: bool) -> dict | None:
    """The second host that was asked and has not answered, for its people and those of the first one."""
    second = event.second
    if not second or second.agreed:
        return None
    can_answer = can_answer_for(db, second)
    if not can_answer and not can_edit:
        return None
    return {
        **second_to_dict(second),
        "can_answer": can_answer,
        # Without anyone there, nobody hears of the invite.
        "is_managed": bool(second.andrew_id or second.org and second.org.is_managed),
    }
