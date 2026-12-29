"""One event: its page, and what the people who run its host do with it."""

import re
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload

from app.api.request import body, day_arg, jpeg_body, message_of, short_list
from app.emails.words import google_url
from app.models.cancellation import find_canceled, remember_canceled
from app.models.claim import with_managed
from app.models.days_off import keep_days_off, skip_days_off, skips_days_off
from app.models.enums import FrequencyType
from app.models.event_dates import (
    OF_ONE_DATE,
    Shift,
    as_of,
    change_date,
    end_before,
    find_later,
    set_change,
    skip_date,
    split,
    stop_before,
    take_change,
    usual_start,
)
from app.models.event_occurrence import Changes, build_occurrences, move_to_clock
from app.models.event_page import (
    all_dates,
    event_page,
    find_date,
    second_to_dict,
)
from app.models.goes_on import ONLY_HERE, family, find_next, whole_series
from app.models.going import (
    anyone_goes,
    day_key,
    day_of,
    go_as_host,
    load_answers,
)
from app.models.hosts import hosts_of
from app.models.limits import count_action, count_message
from app.models.models import (
    CalendarSource,
    Cancellation,
    Category,
    Event,
    EventHost,
    EventOccurrence,
    EventPicture,
    Organization,
    RecurrenceRule,
)
from app.models.organization import default_category_id, own_host
from app.models.picture import POSTERS, new_secret, picture_path, poster_of
from app.models.questions import checked_questions, forget_said
from app.models.recurrence_rule import (
    is_on_pattern,
    move_recurrence,
    recurrence_rule_to_dict,
    save_recurrence_rule,
)
from app.services.calendar_file import calendar_file
from app.services.import_blocks import block_import
from app.services.save_events import keep_going, take_over
from app.services.updates import quote_of, tell_canceled, tell_changes, tell_spots
from app.utils.auth import (
    can_answer_for,
    can_edit_category,
    can_edit_event,
    can_open,
    current_user,
    is_org_member,
    is_site_admin,
    me,
    public,
    runs_event,
)
from app.utils.date import (
    TIMEZONES,
    infer_semester_from_datetime,
    parse_day,
    parse_time,
)

events_bp = Blueprint("events", __name__)

# What a person writes. The form sends others back unchanged, and those are skipped.
FIELDS = ONLY_HERE - {"signup_minutes"} | {
    "signup_closes",
    "title",
    "description",
    "start_datetime",
    "end_datetime",
    "is_all_day",
    "event_timezone",
    "location",
    "category_id",
    "topics",
}
# A change to these can be for some dates. The others say who can come to all of them, and what the poster is.
OF_DATES = OF_ONE_DATE | {"is_all_day", "event_timezone"}
REQUIRED = ("title", "start_datetime", "end_datetime", "event_timezone", "location")
MAX_LENGTHS = {"title": 200, "location": 200, "description": 5000, "signup_url": 500}
PATTERN = ("count", "until", "by_day", "by_month_day", "by_month")
MAX_TIMES = 200
MAX_SPOTS = 2000
MAX_TOPICS = 40
MAX_AGE = timedelta(days=5 * 365)


# ---- What someone wrote


def checked(data: dict, before: dict | None = None) -> dict[str, Any]:
    """The FIELDS in it, ready for the database. `before`: those of the event that they change."""
    fields = {key: value for key, value in data.items() if key in FIELDS}
    for name, value in fields.items():
        if value is None:
            if not Event.__table__.columns[name].nullable:
                abort(400, f"{name} cannot be null")
        elif name in MAX_LENGTHS:
            if not isinstance(value, str):
                abort(400, f"{name} must be text")
            value = fields[name] = value.strip()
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
        elif name == "topics":
            fields[name] = short_list(data, name, str, MAX_TOPICS)
            if any(len(topic) > 60 for topic in value):
                abort(400, "A topic can have at most 60 characters")
        elif name == "questions":
            fields[name] = checked_questions(value)
        else:
            try:
                if name in ("start_datetime", "end_datetime", "signup_closes"):
                    fields[name] = parse_time(value)
                elif name == "event_timezone":
                    if value not in TIMEZONES:
                        raise ValueError
                else:
                    fields[name] = int(value)
            except (AttributeError, KeyError, TypeError, ValueError):
                abort(400, f"Invalid {name}")
    if fields.get("title") == "":
        abort(400, "An event needs a title")
    if "signup_closes" in fields:
        closes = fields.pop("signup_closes")
        fields["signup_minutes"] = closes and _minutes_before(
            closes, {**(before or {}), **fields}
        )
    return fields


def _minutes_before(closes: datetime, fields: dict[str, Any]) -> int:
    zone = ZoneInfo(fields["event_timezone"])
    before = fields["start_datetime"].astimezone(zone) - closes.astimezone(zone)
    if abs(before) > timedelta(days=366):
        abort(400, "signup_closes must be within a year of the event")
    return before // timedelta(minutes=1)


def _check(event: Event) -> None:
    if event.end_datetime < event.start_datetime:
        abort(400, "end_datetime is before start_datetime")
    if not event.guest_list and (
        event.spots or event.signup_minutes is not None or event.questions
    ):
        abort(400, "spots, signup_closes and questions need a guest_list")
    if event.guest_list and event.signup_url:
        abort(400, "People sign up here or at signup_url, not both")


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
        parse_time(until or "2000-01-01")
    except (AttributeError, TypeError, ValueError):
        abort(400, "Invalid until")
    if not isinstance(repeats.get("skips_days_off", False), bool):
        abort(400, "skips_days_off must be true or false")
    count = repeats.get("count")
    if count is not None and not (type(count) is int and 1 <= count <= MAX_TIMES):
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


def where(db, data: dict) -> tuple[int, int]:
    """The host and category of a new event. Without a host the person holds it under their own name, without a category see default_category_id."""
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
        org = db.get(Organization, org_id)
        if not org:
            abort(404, "Organization not found")
        title = str(data.get("title") or "")
        category_id = default_category_id(db, org, me(), title)
    _check_category(db, org_id, category_id)
    return org_id, category_id


def _save_repeats(db, event: Event, rule: RecurrenceRule, repeats: dict) -> None:
    save_recurrence_rule(
        db,
        rule,
        frequency=repeats["frequency"],
        interval=repeats.get("interval") or 1,
        start_datetime=event.start_datetime,
        **{name: repeats.get(name) for name in PATTERN},
    )
    start = event.start_datetime.astimezone(ZoneInfo(event.event_timezone))
    if not is_on_pattern(rule, start):
        abort(400, "The first date is not on one of its days")


def _flush(db) -> None:
    try:
        db.flush()
    except IntegrityError as error:
        if "events_unique_soc" not in str(error.orig):
            raise
        db.rollback()
        abort(409, "This event already exists")


def _build_dates(
    db,
    events: list[Event],
    message: str | None = None,
    known: dict[datetime, datetime] | None = None,
) -> Changes:
    _flush(db)
    ids = {event.id for event in events}
    changes = build_occurrences(db, ids, message, known)
    dates = select(EventOccurrence.event_id).where(EventOccurrence.event_id.in_(ids))
    if set(db.scalars(dates)) != ids:
        abort(400, "The event would have no dates")
    for event in events:
        longest = 7 if event.recurrence_rules else 366
        if event.end_datetime - event.start_datetime > timedelta(days=longest):
            abort(400, f"The event can last at most {longest} days")
    return changes


# ---- The routes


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
    start = fields["start_datetime"]
    repeats = data.get("repeats")
    if repeats is not None:
        _check_repeats(repeats, start)

    event = add_event(db, host, fields, repeats)
    # Not a site admin who adds it for them.
    if host.type != "PERSON" and runs_event(db, event):
        go_as_host(db, me().id, event)
    db.commit()
    return jsonify({"event_id": event.id, "key": event.key}), 201


def add_event(
    db, host: Organization, fields: dict[str, Any], repeats: dict | None = None
) -> Event:
    """A new event with its dates. `fields`: from checked(), with the category."""
    if host.type == "PERSON":
        count_action(db, "event")
    event = Event(
        **fields,
        org_id=host.id,
        semester=infer_semester_from_datetime(fields["start_datetime"]),
        user_edited=[me().id],
    )
    _check(event)
    db.add(event)
    _flush(db)
    if repeats:
        _save_repeats(db, event, RecurrenceRule(event_id=event.id), repeats)
        if repeats.get("skips_days_off"):
            skip_days_off(db, event)
    _build_dates(db, [event])
    take_over(db, host.id, Event.id == event.id)
    return event


def _dates_arg(db, event: Event, data: dict) -> tuple[EventOccurrence, bool] | None:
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
    """The event as it is edited, for the people who can. With a `day` (YYYY-MM-DD) one that repeats is as on that date, and as if it was the first. `tells`: how many people hear of a change to this date, or to it and all later ones."""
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
        }
    )


def _count_told(db, event: Event, shown: EventOccurrence) -> dict[str, int]:
    """Everyone who goes or waits, but the person who asks, for this date and for all from it on."""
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
    }


@events_bp.patch("/events/<int:event_id>")
def update_event(event_id: int):
    """Any of the FIELDS, and `repeats`: a pattern, or null for an event that no longer repeats. With `skips_days_off` it leaves out breaks and holidays.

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
    known, spots, changed, gone = None, event.spots, [event], []

    if dates := _dates_arg(db, event, data):
        shown, only = dates
        fields = _changed(data, as_of(event, shown))
        # Someone who moves the end meant this start.
        if fields.keys() & {"start_datetime", "end_datetime"}:
            fields = {
                "start_datetime": shown.start_datetime,
                "end_datetime": shown.end_datetime,
                **fields,
            }
        if only:
            known = _change_one(db, event, shown, fields, data)
        elif "repeats" in data or fields.keys() & OF_DATES:
            # Both of them are no longer as they were imported.
            _mark_edited(event)
            changed = _change_later(db, event, shown, fields, data)
            event = changed[0]
            if "repeats" in data and not data["repeats"]:
                gone = family(db, event)[1:]
        else:
            _change_all(db, event, fields, data)
    else:
        fields = _changed(data, event.as_dict())
        _change_all(db, event, fields, data)

    for each in changed:
        # An import leaves alone what a person has edited.
        is_own = each.source_url is None and each.calendar_source_id is None
        if is_own or fields.keys() - ONLY_HERE or "repeats" in data:
            _mark_edited(each)
        each.last_updated_at = datetime.now(timezone.utc)
    changes = _build_dates(db, changed, message, known)
    changes.canceled.extend(_delete(db, gone, message))
    ids = [each.id for each in changed]
    tell_changes(db, ids, changes, me(), message)
    take_over(db, event.org_id, Event.id.in_(ids))
    if event.spots != spots:
        tell_spots(db, event, spots, me())
    db.commit()
    return jsonify(event.as_dict())


def _mark_edited(event: Event) -> None:
    event.user_edited = sorted({*(event.user_edited or []), me().id})


def _changed(data: dict, before: dict) -> dict[str, Any]:
    # An empty description is the same as none.
    before = {**before, "description": before["description"] or ""}
    return {
        name: value
        for name, value in checked(data, before).items()
        if (value or "" if name == "description" else value) != before[name]
    }


def _change_one(
    db, event: Event, shown: EventOccurrence, fields: dict[str, Any], data: dict
) -> dict[datetime, datetime]:
    """Gives where the date is now."""
    if "repeats" in data or fields.keys() - OF_ONE_DATE:
        abort(400, "Only the name, time, location and description can differ by date")
    start = fields.get("start_datetime", shown.start_datetime)
    if fields.get("end_datetime", shown.end_datetime) < start:
        abort(400, "end_datetime is before start_datetime")
    zone = event.event_timezone
    if any(
        date_.id != shown.id
        and day_of(date_.start_datetime, zone) == day_of(start, zone)
        for date_ in event.event_occurrences
    ):
        abort(409, "The event is already on that day")
    return {shown.start_datetime: change_date(db, event, shown, fields)}


def _change_later(
    db, event: Event, shown: EventOccurrence, fields: dict[str, Any], data: dict
) -> list[Event]:
    """Changes this date and all later ones, also those that are a series of their own since an earlier change. Gives those series, first the one that goes on from this date."""
    usual, shift = usual_start(event, shown), Shift.between(event, shown, fields)
    event = split(db, event, shown)
    texts = take_change(db, event, usual)
    changed = family(db, event)
    if "repeats" in data:
        # The new pattern begins with this date, wherever it was, and ends where another series goes on.
        here = {"start_datetime": shift.start, "end_datetime": shift.end}
        _change_all(db, event, fields | here, data)
        if data["repeats"] and changed[1:]:
            stop_before(event, changed[1].start_datetime)
        changed, usual = [event], shift.start
    else:
        for each in changed:
            theirs = {name: fields[name] for name in fields.keys() & OF_DATES}
            if "start_datetime" in fields:
                theirs |= shift.of(each, each.start_datetime)
            _change_all(db, each, {**(fields if each is event else {}), **theirs}, {})
        usual = event.start_datetime
    if event.recurrence_rules:
        own = {name: text for name, text in texts.items() if name not in fields}
        set_change(db, event, usual, own, shift.start, shift.end)
    return changed


def _change_all(db, event: Event, fields: dict[str, Any], data: dict) -> None:
    before = event.as_dict()
    skips = bool(event.recurrence_rules) and skips_days_off(event)
    if "category_id" in fields:
        _check_category(db, event.org_id, fields["category_id"])
    if fields.get("guest_list") and anyone_goes(db, event):
        abort(409, "People already go, and were not told of a guest list")
    if not event.recurrence_rules and (
        "title" in fields
        or fields.get("guest_list")
        or fields.get("is_listed") is False
        or data.get("repeats")
    ):
        keep_going(db, event)
    if "event_timezone" in fields:
        move_to_clock(db, event, fields["event_timezone"])
    for name, value in fields.items():
        setattr(event, name, value)
    if "is_listed" in fields:
        # Whoever hides it means all of its dates, and one link is for all of them.
        for other in whole_series(db, event):
            other.is_listed, other.link_key = event.is_listed, event.link_key
    _check(event)
    if "questions" in fields:
        forget_said(db, event, before["questions"])

    rule = event.recurrence_rules[0] if event.recurrence_rules else None
    repeats = data.get("repeats")
    # On other days or at another time, others of its dates are on days without classes.
    skips_again = skips and data.get("repeats", "start_datetime" in fields)
    if skips_again:
        keep_days_off(db, event)
    if rule and "repeats" in data and repeats is None:
        # The database deletes the exceptions of the rule with it.
        db.query(RecurrenceRule).filter_by(event_id=event.id).delete()
    elif rule:
        if "start_datetime" in fields:
            _check_first_date(event.start_datetime)
        move_recurrence(db, rule, before, event)
    if repeats is not None:
        _check_repeats(repeats, event.start_datetime)
        skips_again = repeats.get("skips_days_off", skips)
        _save_repeats(db, event, rule or RecurrenceRule(event_id=event.id), repeats)
    if skips_again:
        skip_days_off(db, event)


@events_bp.delete("/events/<int:event_id>")
def delete_event(event_id: int):
    """All of it, or with `dates` in the body only those, see _dates_arg. Everyone who goes keeps them as canceled and hears of it, with the `message`. What nobody goes to is gone. No import brings back what was canceled, or what it had added itself."""
    db = g.db
    data = body() if request.content_length else {}
    message = message_of(data)
    event = find_edited(db, event_id, lock=True)
    if message:
        count_message(db, event, "Cancel without a message.")
    quote = quote_of(db, event, me(), message)
    gone, canceled = [event], []
    if dates := _dates_arg(db, event, data):
        shown, only = dates
        if not only:
            gone = family(db, event)
        if (skip_date if only else end_before)(db, event, shown):
            gone.remove(event)
            _mark_edited(event)
            event.last_updated_at = datetime.now(timezone.utc)
            _flush(db)
            canceled += build_occurrences(db, [event_id], message).canceled
    canceled += _delete(db, gone, message)
    tell_canceled(db, canceled, me(), quote)
    db.commit()
    return "", 204


def _delete(db, events: list[Event], message: str | None) -> list[Cancellation]:
    canceled = remember_canceled(db, [event.id for event in events], message)
    for event in events:
        others = any(
            row.event_id == event.id and row.user_id != me().id for row in canceled
        )
        block_import(db, event, was_canceled=others)
    # The database deletes everything about them.
    db.query(Event).filter(Event.id.in_([event.id for event in events])).delete()
    return canceled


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
    """An event with what its page needs, if there is one. One from a calendar that was switched off is not shown, and neither is one that is not listed without the `key` in the address, see can_open."""
    event = db.get(
        Event,
        event_id,
        options=[
            joinedload(Event.org).options(with_managed()),
            joinedload(Event.second).joinedload(EventHost.org).options(with_managed()),
            joinedload(Event.recurrence_rules),
            joinedload(Event.calendar_source).load_only(CalendarSource.active),
        ],
    )
    if event and not (event.is_switched_on and can_open(db, event, key_arg())):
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
        canceled = canceled or find_canceled(db, [event_id], None, key_arg())
        return jsonify(canceled) if canceled else abort(404, "Event not found")
    if event.is_class:
        return jsonify({"class_of": event.org.name.split(" ")[0]})
    dates = all_dates(db, event)
    shown = find_date(event, day)
    if not shown or (not day and shown.over_at < datetime.now(timezone.utc)):
        series = family(db, event)
        ids = [each.id for each in series]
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
            # The others have it in their week here.
            "google_url": None if user else google_url(shown),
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
