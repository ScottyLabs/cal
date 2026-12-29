import re
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import aliased, joinedload

from app.api.request import body, for_a_while, short_list, weeks_arg
from app.models.cancellation import canceled_sessions
from app.models.check_in import arrive, is_open, scanned_key
from app.models.dates import dates_of
from app.models.event_page import find_date
from app.models.going import (
    Going,
    day_of,
    go_every_time,
    go_on_day,
    how_events_repeat,
    load_going,
    repeats_by_title,
    who_goes,
)
from app.models.hosts import Second, one_is, other_host
from app.models.models import (
    Event,
    EventOccurrence,
    Organization,
    User,
)
from app.models.picture import picture_path, poster_of
from app.models.questions import Answers, checked_answers, load_said, save_said
from app.models.schedule import current_schedule, find_schedule
from app.models.schedule_sections import (
    campuses_of,
    is_away,
    schedule_sections,
    section_of,
)
from app.models.suggestions import first_weeks, load_person, open_dates, suggest
from app.services.event_emails import confirm
from app.services.updates import forget, forget_removed, load_lines, tell_line
from app.utils.auth import can_open, holds, listed_for, me, public, runs_event
from app.utils.date import DEFAULT_TZ, parse_day
from app.utils.text import course_in

calendar_bp = Blueprint("calendar_bp", __name__)

MAX_CHANGES = 100
# As long as someone studies.
PAST = timedelta(days=5 * 365)

_ONLINE = re.compile(r"(virtual|online|remote|zoom)\b", re.IGNORECASE)

# More than are shown, because some can overlap with the person's own Google Calendar.
MOST_SUGGESTED = 6


@calendar_bp.get("/calendar/campus")
@public
def get_campus_calendar():
    """What clubs and the university hold in these days, for anyone"""
    first, last = weeks_arg()
    dates = dates_of(
        g.db,
        one_is("CLUB", "GROUP"),
        listed_for(),
        first=first,
        last=last,
    )
    return for_a_while(jsonify(_sessions(g.db, dates)), 300)


@calendar_bp.get("/calendar")
def get_calendar():
    """Everything from `start` up to `end` (YYYY-MM-DD) that is relevant to the student: every section and help session of their courses, and every club and campus event. `course_id` adds a course they do not follow.

    `going` is the answer for this date and `every` the one for the whole event. `waiting`: they said yes, but all spots are taken. `hosting`: they are one of those who hold it. Without a `schedule_id` it is for that of this semester, so that nobody has to ask for that first.
    """
    first, last = weeks_arg()
    schedule_id = request.args.get("schedule_id", type=int)

    db = g.db
    user = me()
    if schedule_id is None:
        schedule = current_schedule(db, user)
    elif not (schedule := find_schedule(db, user, schedule_id)):
        abort(404, "Schedule not found")
    sections, terms = schedule_sections(db, schedule)
    going = load_going(db, user.id, sections)
    courses = {
        link.org.name.split(" ")[0]: link.org_id
        for link in schedule.schedule_orgs
        if link.org.type == "COURSE"
    }
    course_id = request.args.get("course_id", type=int)
    course = db.get(Organization, course_id) if course_id else None
    if course and course.type == "COURSE":
        courses[course.name.split(" ")[0]] = course.id
    known = going.event_ids | {event_id for event_id, _ in going.waiting}
    dates = dates_of(
        db,
        or_(
            Organization.type.is_distinct_from("COURSE"),
            and_(Second.id.isnot(None), Second.type.is_distinct_from("COURSE")),
            Event.org_id.in_(courses.values()),
            Second.id.in_(courses.values()),
            Event.id.in_(known),
        ),
        listed_for(user, known),
        first=first,
        last=last,
    )
    return jsonify(
        _sessions(db, dates, courses, going, is_away(campuses_of(terms)))
        + canceled_sessions(db, user.id, first, last)
    )


@calendar_bp.get("/calendar/past")
def get_past():
    """The events the student went to in the last years, the latest first, and of those with one name the last. Classes and office hours are not among them."""
    db = g.db
    now = datetime.now(timezone.utc)
    going = load_going(db, me().id, set())
    dates = dates_of(
        db,
        Event.id.in_(going.event_ids),
        Event.kind == "event",
        first=now - PAST,
        last=now,
    )
    last = {
        (date_.org_id, date_.title): date_
        for date_ in dates
        if date_.over_at <= now
        and going.on(
            date_.event_id, day_of(date_.start_datetime, date_.event.event_timezone)
        )
    }
    found = sorted(last.values(), key=lambda date_: date_.start_datetime, reverse=True)
    return jsonify(
        [s for s in _sessions(db, found, going=going) if s["kind"] == "event"]
    )


@calendar_bp.get("/calendar/suggested")
def get_suggested():
    """A few events for someone who is new, the best first: in their first two weeks on campus, when they are free. As on the calendar, each with a `reason`. Often there are none."""
    db = g.db
    person = load_person(db, me())
    first, last = first_weeks(db, person)
    found = suggest(db, person, open_dates(db, first, last), MOST_SUGGESTED)
    sessions = _sessions(db, [one.date for one in found], going=person.going)
    return jsonify(
        [
            {**session, "reason": one.reason}
            for session, one in zip(sessions, found, strict=True)
        ]
    )


def _is_in_pittsburgh(date_: EventOccurrence) -> bool:
    event = date_.event
    online = event.meeting_url or any(
        _ONLINE.match(place) for place in (date_.location, event.place_in_text or "")
    )
    return event.event_timezone == DEFAULT_TZ.key and not online


def _sessions(
    db,
    dates: list[EventOccurrence],
    courses: dict[str, int] | None = None,
    going: Going | None = None,
    away: bool = False,
) -> list[dict]:
    """As the web app has them. `courses` has the ids by number, and `away` is from is_away()."""
    courses, going = courses or {}, going or Going(set(), set(), {})
    repeats = how_events_repeat(db, dates)

    sessions = []
    for date_ in dates:
        event, host = date_.event, date_.event.org
        day = day_of(date_.start_datetime, event.event_timezone)
        session = {
            "event_id": event.id,
            "key": event.key,
            "day": day.isoformat(),
            "title": date_.title,
            "start": date_.start_datetime.isoformat(),
            "end": date_.end_datetime.isoformat(),
            "all_day": date_.is_all_day,
            "timezone": event.event_timezone,
            "location": event.room or date_.location,
            "host_id": host.id,
            "host": host.name,
            "cohost": other_host(event, host.id),
            "kind": "event",
            "repeats": repeats.get(event.id),
            "going": going.on(event.id, day),
            "waiting": going.waits(event.id, day),
            "every": event.id in going.series,
            "moved_from": date_.moved_from and date_.moved_from.isoformat(),
            "guest_list": event.guest_list,
            "hosting": not event.is_class and holds(going.runs, event),
            "poster": poster_of(date_.title, event.title, event.poster),
            "picture": picture_path(event.id, event.picture),
        }
        if link := event.signup_link:
            session["signup_url"] = link
        if closes := event.closes_for(date_.start_datetime):
            session["signup_closes"] = closes.isoformat()
        if session["repeats"] and not event.recurrence_rules:
            session["every"] = event.id in going.by_title
        if event.is_class:
            session["kind"] = "class"
            session["campus"] = date_.location
            session["section"] = section_of(date_.title)
            session["semester"] = event.semester
            if event.kind == "evening":
                session["is_evening"] = True
        elif host.type == "COURSE":
            session["kind"] = "help"
            session["course_id"] = host.id
        elif host.type == "DEPARTMENT" and (number := course_in(date_.title)):
            # Tutoring comes from an academic center, for one course.
            course_id = courses.get(number)
            if not (course_id or session["going"] or session["waiting"]):
                continue
            session["kind"] = "help"
            session["course_id"] = course_id
        else:
            session["logo"] = host.logo_url
            session["topics"] = event.topics or []
            session["place_in_text"] = event.place_in_text
            if away and _is_in_pittsburgh(date_):
                session["is_far"] = True
            session["is_personal"] = host.type == "PERSON"
            session["about_course"] = courses.get(course_in(date_.title) or "")
        sessions.append(session)
    return sessions


def _check_open(event: Event, day: date | None) -> None:
    """Whether people can still sign up for this day, or without one for the next."""
    if event.spots and event.recurrence_rules and not day:
        abort(409, "Sign up for one date of this event at a time")
    now = datetime.now(timezone.utc)
    shown = find_date(event, day)
    if not shown or shown.over_at < now:
        abort(409, "This event is over")
    closes = event.closes_for(shown.start_datetime)
    if closes and closes <= now:
        abort(409, "Sign-ups for this event are closed")


def _answers_of(db, event: Event, day: date | None, value) -> Answers | None:
    """What the caller says to the questions of an event, or what they said before if they do not say it again. None without questions."""
    if not event.questions:
        return None
    before = load_said(db, event, day, me().id).get(me().id)
    if value is None and before is not None:
        return before
    return checked_answers(event, {} if value is None else value, before or {})


def _with_later(db, changes: list[dict]) -> list[dict]:
    """Every time is also in the series that go on with one since a change."""
    whole = [change["event_id"] for change in changes if not change.get("day")]
    if not whole:
        return changes
    later = aliased(Event)
    goes_on = and_(
        later.follows_id == func.coalesce(Event.follows_id, Event.id),
        later.start_datetime > Event.start_datetime,
    )
    parts = defaultdict(list)
    for event_id, part_id in db.execute(
        select(Event.id, later.id)
        .join(later, goes_on)
        .where(Event.id.in_(whole), Event.kind == "event")
    ):
        parts[event_id].append(part_id)
    return [
        {**change, "event_id": event_id}
        for change in changes
        for event_id in (
            change["event_id"],
            *(() if change.get("day") else parts[change["event_id"]]),
        )
    ]


def _at_door(event: Event, day: date | None, key) -> EventOccurrence | None:
    """The date whose code they scanned, if they did."""
    shown = find_date(event, day) if day and key else None
    if shown and is_open(shown) and scanned_key(shown, key):
        return shown
    return None


@calendar_bp.put("/calendar/going")
def put_going():
    """Applies {"schedule_id", "changes": [{"event_id", "key", "day", "going"}]} in order, all or nothing.

    `key`: from the link of an event that is not listed. Without a `day`, or for an event that happens once, a change is about the whole event. Going to one with a guest list takes `"guest_list": true` in the change: the person was told that the host will see their name. When all spots are taken, they are on the waitlist. With the `door` of an answer to scan() they are there: they can also sign up after the last day for that, and whoever gets a spot is checked in. `answers` are those to the questions of the event, {id: text}, or a list of them where they can choose several. Whoever goes every time gave them already.
    """
    data = body()
    changes = short_list(data, "changes", dict, MAX_CHANGES)
    if not isinstance(data.get("schedule_id"), int | None):
        abort(400, "schedule_id must be an integer")
    for change in changes:
        if not isinstance(change.get("event_id"), int):
            abort(400, "event_id must be an integer")
        if not isinstance(change.get("going"), bool):
            abort(400, "going must be true or false")
        if change.get("day") is not None and not parse_day(change["day"]):
            abort(400, "day must be a date")
        if not isinstance(change.get("key"), str | None):
            abort(400, "key must be text")

    db = g.db
    # Two devices can save the same change at once. Others may write what this person hears of meanwhile: they can hold the event that this waits for.
    db.get(User, me().id, with_for_update={"key_share": True})
    schedule_id = data.get("schedule_id")
    if schedule_id is None:
        schedule = current_schedule(db, me())
    elif not (schedule := find_schedule(db, me(), schedule_id)):
        abort(404, "Schedule not found")
    asked = {change["event_id"] for change in changes}
    changes = _with_later(db, changes)
    ids = {change["event_id"] for change in changes}
    # Two people can want the last spot, so they come one after the other. Always in the same order, or each could wait for the other.
    db.execute(
        select(Event.id)
        .where(
            Event.id.in_(ids),
            Event.spots.isnot(None),
        )
        .order_by(Event.id)
        .with_for_update()
    ).all()
    # This lock keeps a guest list from being turned on meanwhile.
    events = {
        event.id: event
        for event in db.query(Event)
        .options(joinedload(Event.recurrence_rules))
        .filter(Event.id.in_(ids))
        .order_by(Event.id)
        .with_for_update(read=True, of=Event)
    }
    left = {change["event_id"] for change in changes if not change["going"]}
    limited = [event for event in events.values() if event.id in left and event.spots]
    lines = load_lines(db, limited)
    for change in changes:
        event = events.get(change["event_id"])
        if not event or not can_open(db, event, change.get("key")):
            abort(404, "Event not found")
        day, answers, at_door = parse_day(change.get("day")), None, None
        if day and change["going"] and event.recurrence_rules and not event.is_class:
            # The page can be from before a host changed it.
            if not find_date(event, day):
                abort(409, "This date was moved or canceled")
        if event.guest_list and change["going"] and not runs_event(db, event):
            if change.get("guest_list") is not True:
                abort(409, "This event has a guest list")
            at_door = _at_door(event, day, change.get("door"))
            if not at_door:
                _check_open(event, day)
            answers = _answers_of(db, event, day, change.get("answers"))
        if day and (event.recurrence_rules or repeats_by_title(db, event)):
            go_on_day(db, schedule, event, day, change["going"])
        else:
            try:
                go_every_time(db, schedule, event, change["going"])
            except ValueError as error:
                abort(400, str(error))
        db.flush()
        if answers is not None:
            save_said(db, event, day, me().id, answers)
        if not change["going"]:
            forget(db, event, day, me().id)
            continue
        if event.guest_list:
            forget_removed(db, event, me().id)
        if not (at_door and arrive(db, at_door, me().id)) and event.id in asked:
            confirm(db, event, day, me())
    tell_line(db, lines, load_lines(db, limited), me())
    db.commit()
    return "", 204


@calendar_bp.put("/calendar/answers")
def put_answers():
    """Changes what the caller said to the questions of an event that they signed up for, until sign-ups close: {"event_id", "day", "answers"}, as in put_going."""
    data = body()
    event_id, day = data.get("event_id"), parse_day(data.get("day"))
    if type(event_id) is not int or not day:
        abort(400, "event_id must be an integer, and day a date")
    db = g.db
    # The event cannot be split meanwhile, or get other questions.
    event = db.get(Event, event_id, with_for_update={"read": True})
    if not event or not event.questions or me().id not in who_goes(db, event, day):
        abort(404, "You haven't signed up for this event")
    _check_open(event, day)
    before = load_said(db, event, day, me().id)[me().id]
    answers = checked_answers(event, data.get("answers"), before)
    save_said(db, event, day, me().id, answers)
    db.commit()
    return "", 204
