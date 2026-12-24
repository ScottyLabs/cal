import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, g, jsonify, request
from icalendar import Calendar
from icalendar import Event as ICalEvent
from sqlalchemy.orm import selectinload

from app.models.going import choose_section, going_occurrences, schedule_going
from app.models.models import Schedule, ScheduleOrg
from app.models.schedule_sections import schedule_sections
from app.utils.auth import current_user

log = logging.getLogger(__name__)

schedule_bp = Blueprint("old_schedule", __name__)

CAMPUS_TZ = ZoneInfo("America/New_York")


def find_user_schedule(db, user, schedule_id=None):
    schedules = (
        db.query(Schedule)
        .filter(Schedule.user_id == user.id)
        .order_by(Schedule.id)
        .options(selectinload(Schedule.schedule_orgs).joinedload(ScheduleOrg.org))
    )
    if schedule_id is not None:
        schedules = schedules.filter(Schedule.id == schedule_id)
    return schedules.first()


@schedule_bp.route("/export", methods=["GET"])
def get_schedule_download():
    """What the student goes to, as an .ics file"""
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

        for occ in going_occurrences(db, schedule_going(db, schedule)):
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
            if place := occ.event.room or occ.location:
                vevent.add("location", place)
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
    """The courses, with their sections, and the clubs in one schedule, or in the first one"""
    schedule_id = request.args.get("schedule_id", type=int)
    if schedule_id is None and request.args.get("schedule_id"):
        return jsonify({"error": "schedule_id must be an integer"}), 400
    user = current_user()

    db = g.db
    try:
        schedule = find_user_schedule(db, user, schedule_id)
        if not schedule:
            return jsonify({"courses": [], "clubs": []})

        _, terms_by_org = schedule_sections(db, schedule)
        courses = []
        clubs = []
        for org in (link.org for link in schedule.schedule_orgs):
            host = {"org_id": org.id, "name": org.name}
            if org.type == "COURSE":
                courses.append({**host, "terms": terms_by_org[org.id]})
            else:
                clubs.append({**host, "logo": org.logo_url})

        return jsonify({"courses": courses, "clubs": clubs, "schedule_id": schedule.id})
    except Exception:
        log.exception("get_schedule_route failed")
        return jsonify({"error": "Internal server error"}), 500


@schedule_bp.route("/<int:schedule_id>/courses/<int:org_id>/section", methods=["PUT"])
def choose_section_route(schedule_id: int, org_id: int):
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

        try:
            picked = choose_section(db, schedule, org_id, semester, name)
        except LookupError as error:
            return jsonify({"error": str(error)}), 404
        except ValueError as error:
            return jsonify({"error": str(error)}), 400
        db.commit()
        return jsonify({"semester": semester, "picked": picked})
    except Exception:
        log.exception("choose_section failed")
        return jsonify({"error": "Internal server error"}), 500
