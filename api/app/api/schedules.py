"""What someone follows: the courses, with their sections, and the clubs."""

import secrets

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy.dialects.postgresql import insert

from app.api.organizations import find_org
from app.api.request import body
from app.models.going import (
    choose_section,
    forget_class_dates,
)
from app.models.models import Schedule, ScheduleOrg
from app.models.schedule import (
    current_schedule,
    find_schedule,
    list_schedules,
    term_name,
)
from app.models.schedule_sections import schedule_sections
from app.utils.auth import me

schedules_bp = Blueprint("schedules", __name__)


def _find(db, schedule_id: int) -> Schedule:
    """One of the caller. That of someone else is not there either."""
    schedule = find_schedule(db, me(), schedule_id)
    if not schedule:
        abort(404, "Schedule not found")
    return schedule


@schedules_bp.get("/schedule")
def get_schedule():
    """The one with `schedule_id`, or else that of this semester. `setup`: what to ask the person, "first" or "term", until they finish or skip it. `semesters`: all that the person has, newest first. `is_shared`: it has a link for other calendars."""
    db = g.db
    schedule_id = request.args.get("schedule_id", type=int)
    schedule = find_schedule(db, me(), schedule_id) if schedule_id else None
    if not schedule:
        schedule = current_schedule(db, me())
    _, terms_by_org = schedule_sections(db, schedule)
    courses, clubs = [], []
    for org in (link.org for link in schedule.schedule_orgs):
        host = {"org_id": org.id, "name": org.name}
        if org.type == "COURSE":
            courses.append({**host, "terms": terms_by_org[org.id]})
        else:
            clubs.append({**host, "logo": org.logo_url})
    return jsonify(
        {
            "courses": courses,
            "clubs": clubs,
            "schedule_id": schedule.id,
            "name": term_name(schedule.semester or ""),
            "semesters": [
                {
                    "id": one.id,
                    "name": term_name(one.semester or ""),
                    "is_shared": one.feed_token is not None,
                }
                for one in list_schedules(db, me())
            ],
            "setup": schedule.setup,
        }
    )


@schedules_bp.delete("/schedules/<int:schedule_id>/setup")
def finish_setup(schedule_id: int):
    """They finished or skipped it, so nobody asks again."""
    db = g.db
    _find(db, schedule_id).setup = None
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


@schedules_bp.post("/schedules/<int:schedule_id>/feed")
def share_feed(schedule_id: int):
    """The secret in the address of its feed, made the first time"""
    db = g.db
    schedule = _find(db, schedule_id)
    if not schedule.feed_token:
        schedule.feed_token = secrets.token_urlsafe(24)
        db.commit()
    return jsonify({"token": schedule.feed_token})


@schedules_bp.delete("/schedules/<int:schedule_id>/feed")
def stop_feed(schedule_id: int):
    """Calendars that have the address stop getting the schedule."""
    db = g.db
    _find(db, schedule_id).feed_token = None
    db.commit()
    return "", 204
