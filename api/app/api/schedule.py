import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, g, jsonify, request
from icalendar import Calendar
from icalendar import Event as ICalEvent
from sqlalchemy.orm import selectinload

from app.models.models import Category, EventOccurrence, Schedule, ScheduleOrg
from app.models.schedule_org import create_schedule_org
from app.models.schedule_sections import (
    active_events,
    group_sections,
    pick_section,
    schedule_events,
)
from app.utils.auth import current_user

log = logging.getLogger(__name__)

schedule_bp = Blueprint("schedule_bp", __name__)

CAMPUS_TZ = ZoneInfo("America/New_York")


def event_occurrence_to_dict(occurrence: EventOccurrence):
    """Manually serialize EventOccurrence SQLAlchemy object to a dictionary."""
    return {
        "id": occurrence.id,
        "title": occurrence.title,
        "description": occurrence.description,
        "start_datetime": occurrence.start_datetime.isoformat(),
        "end_datetime": occurrence.end_datetime.isoformat(),
        "location": occurrence.location,
        "is_all_day": occurrence.is_all_day,
        "event_timezone": occurrence.event.event_timezone,
        "source_url": occurrence.source_url,
        "recurrence": occurrence.recurrence.name if occurrence.recurrence else None,
        "event_id": occurrence.event_id,
        "org_id": occurrence.org_id,
        "category_id": occurrence.category_id,
    }


def find_user_schedule(db, user, schedule_id=None):
    schedules = (
        db.query(Schedule)
        .filter(Schedule.user_id == user.id)
        .options(selectinload(Schedule.schedule_orgs).joinedload(ScheduleOrg.org))
    )
    if schedule_id is not None:
        schedules = schedules.filter(Schedule.id == schedule_id)
    return schedules.first()


def occurrences_of(db, events) -> list[EventOccurrence]:
    # The events are already in the session, so occurrence.event needs no query.
    return (
        db.query(EventOccurrence)
        .filter(EventOccurrence.event_id.in_([event.id for event in events]))
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        .all()
    )


@schedule_bp.route("/export", methods=["GET"])
def get_schedule_download():
    """returns the schedule as an .ics file"""
    schedule_id = request.args.get("schedule_id", type=int)
    if schedule_id is None and request.args.get("schedule_id"):
        return jsonify({"error": "schedule_id must be an integer"}), 400
    user = current_user()

    try:
        db = g.db
        schedule = find_user_schedule(db, user, schedule_id)

        if schedule is None:
            return jsonify({"error": "Schedule not found"}), 404

        cal = Calendar()
        # PRODID and VERSION are required by RFC 5545; Outlook rejects files without them
        cal.add("prodid", "-//ScottyLabs//CMUCal//EN")
        cal.add("version", "2.0")
        cal.add("x-wr-calname", schedule.name or "CMUCal")

        events_by_org, _ = schedule_events(db, schedule)
        events = [event for shown in events_by_org.values() for event in shown]
        for occ in occurrences_of(db, events):
            vevent = ICalEvent()
            # UIDs must be globally unique, not just unique in our table
            vevent.add("uid", f"{occ.id}@cal.scottylabs.org")
            vevent.add("dtstamp", datetime.now(timezone.utc))

            if occ.is_all_day:
                # All-day events are dates, not times. Take the date in campus time so a UTC conversion can't shift the day.
                start = occ.start_datetime.astimezone(CAMPUS_TZ).date()
                end = occ.end_datetime.astimezone(CAMPUS_TZ).date()
                # DTEND is exclusive for dates, so a one-day event ends the next day
                if end <= start:
                    end = start + timedelta(days=1)
                vevent.add("dtstart", start)
                vevent.add("dtend", end)
            else:
                vevent.add("dtstart", occ.start_datetime)
                vevent.add("dtend", occ.end_datetime)

            vevent.add("summary", occ.title or "Untitled event")
            # Optional fields: leave them out rather than writing "None"
            if occ.location:
                vevent.add("location", occ.location)
            if occ.description:
                vevent.add("description", occ.description)
            cal.add_component(vevent)
    except Exception:
        log.exception("get_schedule_download failed")
        return jsonify({"error": "Internal server error"}), 500

    return (
        cal.to_ical(),
        200,
        {
            "Content-Type": "text/calendar",
            "Content-Disposition": 'attachment; filename="cmucal.ics"',
        },
    )


@schedule_bp.route("/", methods=["GET"])
def get_schedule_route():
    """returns the user's schedule with courses and clubs, their categories, and event occurrences"""
    schedule_id = request.args.get("schedule_id", type=int)
    if schedule_id is None and request.args.get("schedule_id"):
        return jsonify({"error": "schedule_id must be an integer"}), 400
    user = current_user()

    db = g.db
    try:
        # Get specific schedule or user's first schedule
        schedule = find_user_schedule(db, user, schedule_id)
        if not schedule:
            return jsonify({"courses": [], "clubs": []})

        events_by_org, terms_by_org = schedule_events(db, schedule)
        events = [event for shown in events_by_org.values() for event in shown]
        occurrences = defaultdict(list)
        for occurrence in occurrences_of(db, events):
            occurrences[occurrence.event.category_id].append(
                event_occurrence_to_dict(occurrence)
            )
        categories = defaultdict(list)
        for category in (
            db.query(Category)
            .filter(Category.org_id.in_(events_by_org))
            .order_by(Category.id)
        ):
            categories[category.org_id].append(category)

        courses = []
        clubs = []
        for org in (link.org for link in schedule.schedule_orgs):
            data = {
                "org_id": org.id,
                "name": org.name,
                "categories": [
                    {"id": category.id, "name": category.name}
                    for category in categories[org.id]
                ],
                "events": {
                    category.name: occurrences[category.id]
                    for category in categories[org.id]
                },
            }
            # Everything that is not a course is listed with the clubs
            if org.type in ("COURSE", "ACADEMIC"):
                courses.append({**data, "terms": terms_by_org[org.id]})
            else:
                clubs.append(data)

        return jsonify({"courses": courses, "clubs": clubs, "schedule_id": schedule.id})
    except Exception:
        log.exception("get_schedule_route failed")
        return jsonify({"error": "Internal server error"}), 500


@schedule_bp.route("/<int:schedule_id>/courses/<int:org_id>/section", methods=["PUT"])
def choose_section(schedule_id: int, org_id: int):
    """Shows one section of a course in one semester, adding the course if needed.

    A null section means the course is not taken that semester.
    """
    db = g.db
    try:
        data = request.get_json(silent=True)
        if not isinstance(data, dict) or "section" not in data:
            return jsonify({"error": "Missing semester or section"}), 400
        semester, name = data.get("semester"), data["section"]
        if not isinstance(semester, str) or not isinstance(name, str | None):
            return jsonify({"error": "semester and section must be strings"}), 400

        schedule = find_user_schedule(db, current_user(), schedule_id)
        if schedule is None:
            return jsonify({"error": "Schedule not found"}), 404

        sections = group_sections(active_events(db, [org_id])).get(semester)
        if not sections:
            return jsonify({"error": "Course is not offered that semester"}), 404
        if name is not None and name not in {section.name for section in sections}:
            return jsonify({"error": "Section is not offered"}), 400

        link = create_schedule_org(db, schedule_id=schedule.id, org_id=org_id)
        picked = link.sections or {}
        link.sections = {
            **picked,
            semester: pick_section(sections, picked.get(semester, []), name)
            if name is not None
            else [],
        }
        db.commit()
        return jsonify({"semester": semester, "picked": link.sections[semester]})
    except Exception:
        log.exception("choose_section failed")
        return jsonify({"error": "Internal server error"}), 500
