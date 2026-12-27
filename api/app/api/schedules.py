"""What someone follows: the courses, with their sections, and the clubs."""

import secrets
from datetime import datetime

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy.dialects.postgresql import insert

from app.api.organizations import find_org
from app.api.request import body
from app.models.going import (
    choose_section,
    forget_class_dates,
)
from app.models.models import Schedule, ScheduleOrg, User
from app.models.schedule import find_schedule
from app.models.schedule_sections import schedule_sections
from app.utils.auth import me
from app.utils.date import DEFAULT_TZ
from scraper.semester import upcoming_term

schedules_bp = Blueprint("schedules", __name__)


def _find(db, schedule_id: int) -> Schedule:
    """One of the caller. That of someone else is not there either."""
    schedule = find_schedule(db, me(), schedule_id)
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
    mine = g.db.query(Schedule).filter_by(user_id=me().id)
    return jsonify([{"id": s.id, "name": s.name} for s in mine.order_by(Schedule.id)])


@schedules_bp.post("/schedules")
def create_schedule():
    """With `first`, only for someone who has none. Two tabs can both ask for that one."""
    db = g.db
    name = _name()
    if body().get("first"):
        db.get(User, me().id, with_for_update=True)
        if existing := find_schedule(db, me()):
            return jsonify({"id": existing.id, "name": existing.name})
    schedule = Schedule(user_id=me().id, name=name)
    db.add(schedule)
    db.commit()
    return jsonify({"id": schedule.id, "name": schedule.name}), 201


@schedules_bp.get("/schedule")
def get_schedule():
    """The one with `schedule_id`, or else the first: the web app remembers one that can be gone."""
    db = g.db
    schedule_id = request.args.get("schedule_id", type=int)
    schedule = find_schedule(db, me(), schedule_id) or find_schedule(db, me())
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
    schedule = _find(db, schedule_id)
    others = {
        org_id
        for (org_id,) in db.query(ScheduleOrg.org_id)
        .join(Schedule)
        .filter(Schedule.user_id == schedule.user_id, Schedule.id != schedule.id)
    }
    for link in schedule.schedule_orgs:
        if link.org_id not in others:
            forget_class_dates(db, schedule.user_id, link.org_id)
    db.delete(schedule)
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
