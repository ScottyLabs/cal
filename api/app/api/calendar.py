import logging
import re
from datetime import date, datetime, time, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import joinedload

from app.api.request import body, day_arg, for_a_while, short_list
from app.models.cancellation import canceled_sessions
from app.models.event_page import find_date, signup_end
from app.models.going import (
    Going,
    day_of,
    go_every_time,
    go_on_day,
    how_events_repeat,
    load_going,
    repeats_by_title,
)
from app.models.hosts import SECOND, Second, one_is, second_to_dict, with_second
from app.models.models import (
    CalendarSource,
    Event,
    EventOccurrence,
    Organization,
    RecurrenceRule,
    User,
)
from app.models.picture import picture_path
from app.models.schedule import current_schedule, find_schedule
from app.models.schedule_sections import (
    CLASS_SOURCES,
    schedule_sections,
    section_of,
)
from app.models.suggestions import first_weeks, load_person, open_dates, suggest
from app.services.event_emails import forget_unsent, tell_signed_up
from app.utils.auth import listed_for, me, public
from app.utils.date import DEFAULT_TZ, parse_day

log = logging.getLogger(__name__)

calendar_bp = Blueprint("calendar_bp", __name__)

# Six weeks of a month, and a day on both sides for people in other timezones.
MAX_DAYS = 44
MAX_CHANGES = 100

# More than are shown, because some can overlap with the person's own Google Calendar.
MOST_SUGGESTED = 6

COURSE_NUMBER = re.compile(r"\b(\d\d)-?(\d{3})\b")


def _range() -> tuple[datetime, datetime]:
    """From the start of `start` up to the start of `end`, both YYYY-MM-DD."""
    start, end = day_arg("start"), day_arg("end")
    if not start or not end or not 0 < (end - start).days <= MAX_DAYS:
        abort(400, f"start and end must be dates at most {MAX_DAYS} days apart")
    return (
        datetime.combine(start, time(), DEFAULT_TZ),
        datetime.combine(end, time(), DEFAULT_TZ),
    )


@calendar_bp.get("/calendar/campus")
@public
def get_campus_calendar():
    """What clubs and the university hold in these days, for anyone"""
    first, last = _range()
    shown = and_(one_is("CLUB", "GROUP"), listed_for())
    return for_a_while(jsonify(_sessions(g.db, first, last, shown)), 300)


@calendar_bp.get("/calendar")
def get_calendar():
    """Everything from `start` up to `end` (YYYY-MM-DD) that is relevant to the student: every section and help session of their courses, and every club and campus event. `course_id` adds a course they do not follow.

    `going` is the answer for this date and `every` the one for the whole event. `waiting`: they said yes, but all spots are taken.
    """
    first, last = _range()
    schedule_id = request.args.get("schedule_id", type=int)

    db = g.db
    user = me()
    schedule = find_schedule(db, user, schedule_id)
    if schedule_id is not None and schedule_id > 0 and not schedule:
        abort(404, "Schedule not found")
    sections = schedule_sections(db, schedule)[0] if schedule else set()
    going = load_going(db, user.id, sections)
    courses = {
        link.org.name.split(" ")[0]: link.org_id
        for link in (schedule.schedule_orgs if schedule else [])
        if link.org.type == "COURSE"
    }
    course_id = request.args.get("course_id", type=int)
    course = db.get(Organization, course_id) if course_id else None
    if course and course.type == "COURSE":
        courses[course.name.split(" ")[0]] = course.id
    known = going.event_ids | {event_id for event_id, _ in going.waiting}
    shown = and_(
        or_(
            Organization.type.is_distinct_from("COURSE"),
            and_(Second.id.isnot(None), Second.type.is_distinct_from("COURSE")),
            EventOccurrence.org_id.in_(courses.values()),
            Second.id.in_(courses.values()),
            EventOccurrence.event_id.in_(known),
        ),
        listed_for(user, known),
    )
    return jsonify(
        _sessions(db, first, last, shown, courses, going)
        + canceled_sessions(db, user.id, first, last)
    )


@calendar_bp.get("/calendar/suggested")
def get_suggested():
    """A few events for someone who is new, the best first: in their first two weeks on campus, when they are free. As on the calendar, each with a `reason`. Often there are none."""
    db = g.db
    person = load_person(db, me())
    first, last = first_weeks(db, person)
    found = suggest(db, person, open_dates(db, first, last), MOST_SUGGESTED)
    shown = EventOccurrence.id.in_([one.date.id for one in found])
    sessions = {
        (session["event_id"], session["start"]): session
        for session in _sessions(db, first, last, shown, going=person.going)
    }
    return jsonify(
        [
            {
                **sessions[one.date.event_id, one.date.start_datetime.isoformat()],
                "reason": one.reason,
            }
            for one in found
        ]
    )


def _sessions(
    db,
    first: datetime,
    last: datetime,
    shown,
    courses: dict[str, int] | None = None,
    going: Going | None = None,
) -> list[dict]:
    """The dates in between, as the web app has them. `courses` has the ids by number."""
    courses, going = courses or {}, going or Going(set(), set(), {})
    dates = with_second(
        select(
            EventOccurrence.event_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.moved_from,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            EventOccurrence.org_id,
            Event.event_timezone,
            Event.source_url,
            Event.semester,
            Event.room,
            Event.guest_list,
            Event.is_listed,
            Event.poster,
            Event.picture,
            Event.topics,
            Event.place_in_text,
            Organization.name.label("host"),
            Organization.type.label("host_type"),
            Organization.logo_url,
            RecurrenceRule.frequency,
            RecurrenceRule.interval,
            *SECOND,
        )
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, EventOccurrence.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .outerjoin(RecurrenceRule, RecurrenceRule.event_id == Event.id)
    )
    rows = db.execute(
        dates.where(
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            shown,
            EventOccurrence.is_on(first, last),
        ).order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    ).all()
    repeats = how_events_repeat(db, rows)

    sessions = []
    for row in rows:
        day = day_of(row.start_datetime, row.event_timezone)
        session = {
            "event_id": row.event_id,
            "day": day.isoformat(),
            "title": row.title,
            "start": row.start_datetime.isoformat(),
            "end": row.end_datetime.isoformat(),
            "all_day": row.is_all_day,
            "timezone": row.event_timezone,
            "location": row.room or row.location,
            "host_id": row.org_id,
            "host": row.host,
            "cohost": second_to_dict(row),
            "kind": "event",
            "repeats": repeats.get(row.event_id),
            "going": going.on(row.event_id, day),
            "waiting": going.waits(row.event_id, day),
            "every": row.event_id in going.series,
            "moved_from": row.moved_from and row.moved_from.isoformat(),
            "guest_list": row.guest_list,
            "poster": row.poster,
            "picture": picture_path(row.event_id, row.picture),
        }
        if session["repeats"] and not row.frequency:
            session["every"] = row.event_id in going.by_title
        if row.source_url in CLASS_SOURCES:
            session["kind"] = "class"
            session["campus"] = row.location
            session["section"] = section_of(row.title)
            session["semester"] = row.semester
        elif row.host_type == "COURSE":
            session["kind"] = "help"
            session["course_id"] = row.org_id
        elif row.host_type == "DEPARTMENT" and (
            named := COURSE_NUMBER.search(row.title)
        ):
            # Tutoring comes from an academic center, for one course.
            course_id = courses.get("-".join(named.groups()))
            if not (course_id or session["going"] or session["waiting"]):
                continue
            session["kind"] = "help"
            session["course_id"] = course_id
        else:
            session["logo"] = row.logo_url
            session["topics"] = row.topics or []
            session["place_in_text"] = row.place_in_text
        sessions.append(session)
    return sessions


def _check_open(event: Event, day: date | None) -> None:
    """Whether people can still sign up for this day, or without one for the next."""
    if event.spots and event.recurrence_rules and not day:
        abort(409, "Sign up for one date of this event at a time")
    if not event.signup_closes:
        return
    shown = find_date(event, day)
    if not shown:
        abort(404, "The event is not on that day")
    closes = signup_end(event, shown.start_datetime)
    if closes and closes <= datetime.now(timezone.utc):
        abort(409, "Sign-ups for this event are closed")


@calendar_bp.put("/calendar/going")
def put_going():
    """Applies {"schedule_id", "changes": [{"event_id", "day", "going"}]} in order, all or nothing.

    Without a `day`, or for an event that happens once, a change is about the whole event. Going to one with a guest list takes `"guest_list": true` in the change: the person was told that the host will see their name. When all spots are taken, they are on the waitlist.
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

    db = g.db
    # Two devices can save the same change at once.
    db.get(User, me().id, with_for_update=True)
    schedule_id = data.get("schedule_id")
    if schedule_id is None:
        schedule, _ = current_schedule(db, me())
    elif not (schedule := find_schedule(db, me(), schedule_id)):
        abort(404, "Schedule not found")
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
    for change in changes:
        event = events.get(change["event_id"])
        if not event:
            abort(404, "Event not found")
        if (
            event.guest_list
            and change["going"]
            and change.get("guest_list") is not True
        ):
            abort(409, "This event has a guest list")
        day = parse_day(change.get("day"))
        if change["going"]:
            _check_open(event, day)
        if day and (event.recurrence_rules or repeats_by_title(db, event)):
            go_on_day(db, schedule, event, day, change["going"])
        else:
            try:
                go_every_time(db, schedule, event, change["going"])
            except ValueError as error:
                abort(400, str(error))
        db.flush()
        if change["going"]:
            tell_signed_up(db, event, day, me())
        else:
            forget_unsent(db, event, day, me().id)
    db.commit()
    return "", 204
