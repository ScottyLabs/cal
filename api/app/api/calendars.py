"""The calendars that a host has linked, whose events are copied and kept up to date."""

import threading
from datetime import datetime, timezone

from flask import Blueprint, abort, current_app, g, jsonify
from itsdangerous import BadSignature, URLSafeSerializer
from sqlalchemy import func, select

from app.api.organizations import find_org
from app.api.request import body, one_at_a_time
from app.errors.ical import ICalFetchError
from app.models.cancellation import remember_canceled
from app.models.models import CalendarSource, Category, Event
from app.services import ical
from app.services.calendar_sync import import_calendar, next_sync, read_link
from app.services.course_page import OtherSemester
from app.services.ical import (
    SECRET_LINK_MESSAGE,
    is_secret_google_link,
)
from app.utils.auth import can_edit_category, is_org_member, me

calendars_bp = Blueprint("calendars", __name__)


def _find(db, org_id: int, source_id: int) -> CalendarSource:
    # The lock keeps two changes of one calendar apart.
    source = (
        db.query(CalendarSource)
        .filter_by(id=source_id, org_id=org_id)
        .with_for_update()
        .one_or_none()
    )
    if not source:
        abort(404, "Calendar not found")
    if not can_edit_category(db, org_id, source.category_id):
        abort(403)
    return source


def _new_link(db, org_id: int) -> tuple[str, int]:
    """The `url` and `category_id` that someone wants to link, if they may. Whole calendars are for clubs and courses: people add their own events one by one, a few a day."""
    data = body()
    url, category_id = data.get("url"), data.get("category_id")
    if not isinstance(url, str) or not url or not isinstance(category_id, int):
        abort(400, "Missing url or category_id")
    org = find_org(db, org_id)
    category = db.get(Category, category_id)
    if not category or category.org_id != org_id:
        abort(400, "Category does not belong to that org")
    if not can_edit_category(db, org_id, category_id) or org.type == "PERSON":
        abort(403)
    if is_secret_google_link(url):
        abort(400, SECRET_LINK_MESSAGE)
    return url, category_id


def _signer() -> URLSafeSerializer:
    return URLSafeSerializer(current_app.config["SECRET_KEY"], salt="course page")


def _checked_page(url: str) -> dict | None:
    """What the preview of this link found, if it was a web page."""
    reading = body().get("reading")
    if not isinstance(reading, str):
        return None
    try:
        checked = _signer().loads(reading)
    except BadSignature:
        abort(400, "Invalid reading")
    return checked["page"] if checked["url"] == url else None


def _to_dict(source: CalendarSource, events: int) -> dict:
    def iso(value):
        return value.isoformat() if value else None

    return {
        "id": source.id,
        "url": source.url,
        "active": source.active,
        "category_id": source.category_id,
        "event_count": events,
        "last_sync_status": source.last_sync_status,
        "last_error": source.last_error if source.last_sync_status == "error" else None,
        "last_fetched_at": iso(source.last_fetched_at),
    }


@calendars_bp.get("/organizations/<int:org_id>/calendars")
def get_calendars(org_id: int):
    db = g.db
    # The address of a calendar can be a secret one.
    if not is_org_member(db, org_id):
        abort(403)
    rows = (
        db.query(CalendarSource, func.count(Event.id))
        .outerjoin(Event, Event.calendar_source_id == CalendarSource.id)
        .filter(CalendarSource.org_id == org_id)
        .group_by(CalendarSource.id)
        .order_by(CalendarSource.id)
    )
    return jsonify([_to_dict(source, events) for source, events in rows])


@calendars_bp.post("/organizations/<int:org_id>/calendars/preview")
def preview_calendar(org_id: int):
    """What linking would copy, or why it cannot. Writes nothing."""
    url, _ = _new_link(g.db, org_id)
    org = find_org(g.db, org_id)
    try:
        with one_at_a_time():
            feed, page = read_link(url, org)
        # What the AI found on a page comes back with the link, so that what was checked is what is imported.
        reading = page and _signer().dumps({"url": url, "page": page})
        return jsonify({**ical.preview(feed), "reading": reading})
    except OtherSemester as error:
        # One that is linked follows its page, but this one is not linked yet.
        abort(
            400,
            f"This page still shows {error.semester}. Update it, then link it again.",
        )
    except ICalFetchError as error:
        abort(400, error.message)


@calendars_bp.post("/organizations/<int:org_id>/calendars")
def link_calendar(org_id: int):
    """Starts copying its events, see get_calendar for how that goes. One that is linked already is copied again."""
    db = g.db
    url, category_id = _new_link(db, org_id)
    org = find_org(db, org_id)
    source = (
        db.query(CalendarSource).filter_by(url=url, category_id=category_id).first()
    )
    if not source:
        source = CalendarSource(
            url=url,
            org_id=org_id,
            category_id=category_id,
            default_event_type="CLUB" if org.type == "CLUB" else "ACADEMIC",
            created_by_user_id=me().id,
        )
        db.add(source)
    source.active = True
    source.last_sync_status = "pending"
    if checked := _checked_page(url):
        source.page = checked
    db.flush()
    source.next_due_at = next_sync(source)
    # Before the copy starts, which has a session of its own.
    db.commit()
    threading.Thread(target=import_calendar, args=(source.id,), daemon=True).start()
    return jsonify({"id": source.id}), 201


@calendars_bp.get("/organizations/<int:org_id>/calendars/<int:source_id>")
def get_calendar(org_id: int, source_id: int):
    """How the copy is going"""
    db = g.db
    source = _find(db, org_id, source_id)
    events = db.query(Event).filter_by(calendar_source_id=source_id).count()
    return jsonify({"status": source.last_sync_status, "events": events})


@calendars_bp.patch("/organizations/<int:org_id>/calendars/<int:source_id>")
def switch_calendar(org_id: int, source_id: int):
    """`active` says whether its events are shown."""
    db = g.db
    source = _find(db, org_id, source_id)
    active = body().get("active")
    if not isinstance(active, bool):
        abort(400, "active must be true or false")
    source.active = active
    source.updated_at = datetime.now(timezone.utc)
    db.commit()
    return jsonify({"active": active})


@calendars_bp.delete("/organizations/<int:org_id>/calendars/<int:source_id>")
def unlink_calendar(org_id: int, source_id: int):
    """With its events"""
    db = g.db
    _find(db, org_id, source_id)
    events = select(Event.id).where(Event.calendar_source_id == source_id)
    remember_canceled(db, db.scalars(events))
    db.query(Event).filter_by(calendar_source_id=source_id).delete()
    db.query(CalendarSource).filter_by(id=source_id).delete()
    db.commit()
    return "", 204
