"""What someone follows: the courses, with their sections, and the clubs."""

from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, g, jsonify, request
from icalendar import Calendar
from icalendar import Event as ICalEvent
from sqlalchemy.dialects.postgresql import insert

from app.api.organizations import find_org
from app.api.request import body
from app.models.going import (
    choose_section,
    forget_class_dates,
    going_occurrences,
    schedule_going,
)
from app.models.models import Schedule, ScheduleOrg
from app.models.schedule import find_schedule
from app.models.schedule_sections import schedule_sections
from app.utils.auth import current_user
from app.utils.date import DEFAULT_TZ
from scraper.semester import upcoming_term

schedules_bp = Blueprint("schedules", __name__)


def _find(db, schedule_id: int) -> Schedule:
    """One of the caller. That of someone else is not there either."""
    schedule = find_schedule(db, current_user(), schedule_id)
    if not schedule:
        abort(404, "Schedule not found")
    return schedule


def _name() -> str:
    name = body().get("name")
    if not isinstance(name, str) or not name.strip():
        abort(400, "Missing name")
    return name.strip()


@schedules_bp.get("/term")
def get_term():
    """The term a new schedule is for, as in "Spring 2027", for its name"""
    return jsonify({"name": upcoming_term(datetime.now(DEFAULT_TZ).date())})


@schedules_bp.get("/schedules")
def get_schedules():
    mine = g.db.query(Schedule).filter_by(user_id=current_user().id)
    return jsonify([{"id": s.id, "name": s.name} for s in mine.order_by(Schedule.id)])


@schedules_bp.post("/schedules")
def create_schedule():
    db = g.db
    schedule = Schedule(user_id=current_user().id, name=_name())
    db.add(schedule)
    db.commit()
    return jsonify({"id": schedule.id, "name": schedule.name}), 201


@schedules_bp.get("/schedule")
def get_schedule():
    """The one with `schedule_id`, or else the first: the web app remembers one that can be gone."""
    db = g.db
    schedule_id = request.args.get("schedule_id", type=int)
    schedule = find_schedule(db, current_user(), schedule_id) or find_schedule(
        db, current_user()
    )
    if not schedule:
        return jsonify({"courses": [], "clubs": []})
    _, terms_by_org = schedule_sections(db, schedule)
    courses, clubs = [], []
    for org in (link.org for link in schedule.schedule_orgs):
        host = {"org_id": org.id, "name": org.name}
        if org.type == "COURSE":
            courses.append({**host, "terms": terms_by_org[org.id]})
        else:
            clubs.append({**host, "logo": org.logo_url})
    return jsonify({"courses": courses, "clubs": clubs, "schedule_id": schedule.id})


@schedules_bp.patch("/schedules/<int:schedule_id>")
def rename_schedule(schedule_id: int):
    db = g.db
    schedule = _find(db, schedule_id)
    schedule.name = _name()
    db.commit()
    return jsonify({"id": schedule.id, "name": schedule.name})


@schedules_bp.delete("/schedules/<int:schedule_id>")
def delete_schedule(schedule_id: int):
    db = g.db
    db.delete(_find(db, schedule_id))
    db.commit()
    return "", 204


@schedules_bp.put("/schedules/<int:schedule_id>/organizations/<int:org_id>")
def follow(schedule_id: int, org_id: int):
    db = g.db
    _find(db, schedule_id)
    find_org(db, org_id)
    db.execute(
        insert(ScheduleOrg)
        .values(schedule_id=schedule_id, org_id=org_id)
        .on_conflict_do_nothing()
    )
    db.commit()
    return "", 204


@schedules_bp.delete("/schedules/<int:schedule_id>/organizations/<int:org_id>")
def unfollow(schedule_id: int, org_id: int):
    db = g.db
    schedule = _find(db, schedule_id)
    removed = (
        db.query(ScheduleOrg)
        .filter_by(schedule_id=schedule_id, org_id=org_id)
        .delete(synchronize_session=False)
    )
    if not removed:
        abort(404, "Organization not found in schedule")
    db.expire(schedule)
    forget_class_dates(db, schedule.user_id, org_id)
    db.commit()
    return "", 204


@schedules_bp.put("/schedules/<int:schedule_id>/organizations/<int:org_id>/section")
def choose(schedule_id: int, org_id: int):
    """Shows one section of a course in one semester, adding the course if needed.

    A null section means the course is not taken that semester.
    """
    db = g.db
    data = body()
    semester, section = data.get("semester"), data.get("section")
    if (
        "section" not in data
        or not isinstance(semester, str)
        or not isinstance(section, str | None)
    ):
        abort(400, "semester and section must be strings")
    schedule = _find(db, schedule_id)
    try:
        picked = choose_section(db, schedule, org_id, semester, section)
    except LookupError as error:
        abort(404, str(error))
    except ValueError as error:
        abort(400, str(error))
    db.commit()
    return jsonify({"semester": semester, "picked": picked})


@schedules_bp.get("/schedules/<int:schedule_id>/export")
def export_schedule(schedule_id: int):
    """What the student goes to, as an .ics file"""
    db = g.db
    schedule = _find(db, schedule_id)
    calendar = Calendar()
    # RFC 5545 asks for both. Outlook rejects files without them.
    calendar.add("prodid", "-//ScottyLabs//CMUCal//EN")
    calendar.add("version", "2.0")
    calendar.add("x-wr-calname", schedule.name or "CMUCal")
    for date in going_occurrences(db, schedule_going(db, schedule)):
        calendar.add_component(_to_ical(date))
    return (
        calendar.to_ical(),
        200,
        {
            "Content-Type": "text/calendar",
            "Content-Disposition": 'attachment; filename="cmucal.ics"',
        },
    )


def _to_ical(date) -> ICalEvent:
    event = ICalEvent()
    # Unique everywhere, not just in our table.
    event.add("uid", f"{date.id}@cal.scottylabs.org")
    event.add("dtstamp", datetime.now(timezone.utc))
    if date.is_all_day:
        # On the clock of the campus, or the day can be another one. The end is the day after the last one.
        start = date.start_datetime.astimezone(DEFAULT_TZ).date()
        end = date.end_datetime.astimezone(DEFAULT_TZ).date()
        event.add("dtstart", start)
        event.add("dtend", max(end, start + timedelta(days=1)))
    else:
        event.add("dtstart", date.start_datetime)
        event.add("dtend", date.end_datetime)
    event.add("summary", date.title or "Untitled event")
    if place := date.event.room or date.location:
        event.add("location", place)
    if date.description:
        event.add("description", date.description)
    return event
