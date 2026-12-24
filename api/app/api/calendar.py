import logging
import re
from collections import defaultdict
from datetime import datetime, time

from flask import Blueprint, g, jsonify, request
from sqlalchemy import or_, select, tuple_

from app.api.schedule import CAMPUS_TZ, find_user_schedule
from app.models.going import (
    BY_TITLE,
    day_of,
    go_every_time,
    go_on_day,
    how_days_repeat,
    load_going,
    repeats_by_title,
)
from app.models.models import (
    CalendarSource,
    Event,
    EventOccurrence,
    Organization,
    RecurrenceRule,
)
from app.models.recurrence_rule import how_it_repeats
from app.models.schedule_sections import (
    SOC_SOURCE_URL,
    schedule_sections,
    section_of,
)
from app.utils.auth import current_user
from app.utils.date import parse_day

log = logging.getLogger(__name__)

calendar_bp = Blueprint("calendar_bp", __name__)

# Six weeks of a month, and a day on both sides for people in other timezones.
MAX_DAYS = 44

COURSE_NUMBER = re.compile(r"\b(\d\d)-?(\d{3})\b")


def _bad(message: str):
    return jsonify({"error": message}), 400


def _repeats(db, rows) -> dict[int, str]:
    """ "weekly" or "other" for the events that happen more than once, by themselves or as several events with one title."""
    repeats = {}
    titles = {}
    for row in rows:
        if row.frequency:
            repeats[row.event_id] = how_it_repeats(row.frequency, row.interval)
        elif not row.guest_list:
            titles[row.event_id] = (row.org_id, row.title)

    dates = defaultdict(set)
    for org_id, title, start, timezone in db.execute(
        select(
            Event.org_id, Event.title, Event.start_datetime, Event.event_timezone
        ).where(tuple_(Event.org_id, Event.title).in_(set(titles.values())), BY_TITLE)
    ):
        dates[org_id, title].add(day_of(start, timezone))
    for event_id, title in titles.items():
        if how := how_days_repeat(dates[title]):
            repeats[event_id] = how
    return repeats


@calendar_bp.route("/", methods=["GET"])
def get_calendar():
    """Everything from `start` up to `end` (YYYY-MM-DD) that is relevant to the student: every section and help session of their courses, and every club and campus event. `course_id` adds a course they do not follow.

    `going` is the answer for this date and `every` the one for the whole event.
    """
    start, end = (
        parse_day(request.args.get("start")),
        parse_day(request.args.get("end")),
    )
    if not start or not end or not 0 < (end - start).days <= MAX_DAYS:
        return _bad(f"start and end must be dates at most {MAX_DAYS} days apart")
    schedule_id = request.args.get("schedule_id", type=int)

    db = g.db
    try:
        user = current_user()
        schedule = find_user_schedule(db, user, schedule_id)
        sections = schedule_sections(db, schedule)[0] if schedule else set()
        going = load_going(db, user.id, sections)
        courses = {
            link.org.name.split(" ")[0]: link.org_id
            for link in (schedule.schedule_orgs if schedule else [])
            if link.org.type == "COURSE"
        }
        course = db.get(Organization, request.args.get("course_id", 0, type=int))
        if course and course.type == "COURSE":
            courses[course.name.split(" ")[0]] = course.id

        first, last = (datetime.combine(day, time(), CAMPUS_TZ) for day in (start, end))
        rows = db.execute(
            select(
                EventOccurrence.event_id,
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.end_datetime,
                EventOccurrence.is_all_day,
                EventOccurrence.location,
                EventOccurrence.org_id,
                Event.event_timezone,
                Event.source_url,
                Event.semester,
                Event.guest_list,
                Organization.name.label("host"),
                Organization.type.label("host_type"),
                RecurrenceRule.frequency,
                RecurrenceRule.interval,
            )
            .join(Event, EventOccurrence.event_id == Event.id)
            .join(Organization, EventOccurrence.org_id == Organization.id)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .outerjoin(RecurrenceRule, RecurrenceRule.event_id == Event.id)
            .where(
                or_(Event.calendar_source_id.is_(None), CalendarSource.active),
                or_(
                    Organization.type.is_distinct_from("COURSE"),
                    EventOccurrence.org_id.in_(courses.values()),
                    EventOccurrence.event_id.in_(going.event_ids),
                ),
                EventOccurrence.start_datetime < last,
                # An event with no length is on the day it starts.
                or_(
                    EventOccurrence.start_datetime >= first,
                    EventOccurrence.end_datetime > first,
                ),
            )
            .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        ).all()
        repeats = _repeats(db, rows)

        sessions = []
        for row in rows:
            session = {
                "event_id": row.event_id,
                "day": day_of(row.start_datetime, row.event_timezone).isoformat(),
                "title": row.title,
                "start": row.start_datetime.isoformat(),
                "end": row.end_datetime.isoformat(),
                "all_day": row.is_all_day,
                "timezone": row.event_timezone,
                "location": row.location,
                "host_id": row.org_id,
                "host": row.host,
                "kind": "event",
                "repeats": repeats.get(row.event_id),
                "going": going.on(
                    row.event_id, day_of(row.start_datetime, row.event_timezone)
                ),
                "every": row.event_id in going.series,
                "guest_list": row.guest_list,
            }
            if session["repeats"] and not row.frequency:
                session["every"] = row.event_id in going.by_title
            if row.source_url == SOC_SOURCE_URL:
                session["kind"] = "class"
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
                if not course_id and not session["going"]:
                    continue
                session["kind"] = "help"
                session["course_id"] = course_id
            sessions.append(session)
        return jsonify(sessions)
    except Exception:
        log.exception("get_calendar failed")
        return jsonify({"error": "Internal server error"}), 500


@calendar_bp.route("/going", methods=["PUT"])
def put_going():
    """Applies {"schedule_id", "changes": [{"event_id", "day", "going"}]} in order, all or nothing.

    Without a `day`, or for an event that happens once, a change is about the whole event. Going to one with a guest list takes `"guest_list": true` in the change: the person was told that the host will see their name.
    """
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return _bad("Body must be a JSON object")
    changes = data.get("changes")
    if not isinstance(changes, list) or not all(isinstance(c, dict) for c in changes):
        return _bad("changes must be a list")
    if not isinstance(data.get("schedule_id"), int | None):
        return _bad("schedule_id must be an integer")
    for change in changes:
        if not isinstance(change.get("event_id"), int):
            return _bad("event_id must be an integer")
        if not isinstance(change.get("going"), bool):
            return _bad("going must be true or false")
        if change.get("day") is not None and not parse_day(change["day"]):
            return _bad("day must be a date")

    db = g.db
    try:
        schedule = find_user_schedule(db, current_user(), data.get("schedule_id"))
        if not schedule:
            return jsonify({"error": "Schedule not found"}), 404
        for change in changes:
            # The lock keeps a guest list from being turned on meanwhile.
            event = db.get(Event, change["event_id"], with_for_update={"read": True})
            if not event:
                return jsonify({"error": "Event not found"}), 404
            if (
                event.guest_list
                and change["going"]
                and change.get("guest_list") is not True
            ):
                return jsonify({"error": "This event has a guest list"}), 409
            day = parse_day(change.get("day"))
            if day and (event.recurrence_rules or repeats_by_title(db, event)):
                go_on_day(db, schedule, event, day, change["going"])
            else:
                try:
                    go_every_time(db, schedule, event, change["going"])
                except ValueError as error:
                    return _bad(str(error))
            db.flush()
        db.commit()
        return "", 204
    except Exception:
        log.exception("put_going failed")
        return jsonify({"error": "Internal server error"}), 500
