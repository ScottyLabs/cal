"""One host, a club, course or person: its page and what its people manage."""

import re
from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import or_, select

from app.api.request import body, day_arg
from app.models.cancellation import remember_canceled
from app.models.claim import host_standing
from app.models.free_times import free_times
from app.models.going import how_events_repeat
from app.models.models import (
    CalendarSource,
    Category,
    Event,
    EventOccurrence,
    Organization,
    RecurrenceRule,
)
from app.models.schedule_sections import IS_CLASS
from app.models.series import group_series
from app.models.topics import is_for_everyone
from app.utils.auth import (
    ORG_ROLES,
    can_manage_org,
    current_user,
    is_site_admin,
    listed_for,
    org_admin_record,
    public,
)
from scraper.tartanconnect_groups import BASE_URL as TARTANCONNECT_URL

MAX_DESCRIPTION = 2000

orgs_bp = Blueprint("organizations", __name__)

# How far back an org's events still say something about it.
RECENT = timedelta(days=180)


def find_org(db, org_id: int) -> Organization:
    org = db.get(Organization, org_id)
    if not org:
        abort(404, "Organization not found")
    return org


def on_tartanconnect(org: Organization) -> bool:
    return (org.join_url or "").startswith(TARTANCONNECT_URL)


def is_imported(org: Organization) -> bool:
    """The next import would make it again, under another id and without its followers."""
    return org.type not in ("CLUB", "PERSON") or on_tartanconnect(org)


@orgs_bp.get("/organizations/<int:org_id>")
@public
def get_organization(org_id: int):
    """What its managers see: the categories, and the dates of the events in each"""
    db = g.db
    org = find_org(db, org_id)
    categories = (
        db.query(Category.id, Category.name)
        .filter(Category.org_id == org_id)
        .order_by(Category.id)
        .all()
    )
    events = {name: [] for _, name in categories}
    rows = (
        db.query(
            EventOccurrence,
            Event.event_timezone,
            Category.name,
            or_(Event.source_url.isnot(None), Event.calendar_source_id.isnot(None)),
            IS_CLASS,
        )
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Category, Event.category_id == Category.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            Event.org_id == org_id,
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            listed_for(current_user()),
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    )
    for date, event_timezone, category, is_imported, is_class in rows:
        events[category].append(
            {
                "id": date.id,
                "title": date.title,
                "description": date.description,
                "start_datetime": date.start_datetime.isoformat(),
                "end_datetime": date.end_datetime.isoformat(),
                "location": date.location,
                "is_all_day": date.is_all_day,
                "event_timezone": event_timezone,
                "is_imported": is_imported,
                "is_class": is_class,
                "recurrence": date.recurrence.name if date.recurrence else None,
                "event_id": date.event_id,
                "org_id": date.org_id,
                "category_id": date.category_id,
            }
        )
    return jsonify(
        {
            "org_id": org.id,
            "name": org.name,
            "type": org.type,
            "description": org.description,
            "website": org.website,
            "categories": [{"id": id, "name": name} for id, name in categories],
            "events": events,
        }
    )


@orgs_bp.patch("/organizations/<int:org_id>")
def update_organization(org_id: int):
    """What the page says about a club: its `description` and `website`. An import fills in only what is empty here."""
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    org = find_org(db, org_id)
    data = body()
    description, website = (
        str(data.get(name) or "").strip() for name in ("description", "website")
    )
    if len(description) > MAX_DESCRIPTION:
        abort(400, f"description can have at most {MAX_DESCRIPTION} characters")
    if website and not re.fullmatch(r"https?://[^\s<>\"]{1,500}", website):
        abort(400, "website must be a link")
    org.description, org.website = description or None, website or None
    db.commit()
    return "", 204


@orgs_bp.delete("/organizations/<int:org_id>")
def delete_organization(org_id: int):
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    if is_imported(find_org(db, org_id)) and not is_site_admin():
        abort(403, "Only a site admin can delete a page that is imported")
    remember_canceled(db, db.scalars(select(Event.id).where(Event.org_id == org_id)))
    # The database deletes everything in the org; the session would try to null its keys instead.
    db.query(Organization).filter_by(id=org_id).delete()
    db.commit()
    return "", 204


@orgs_bp.get("/organizations/<int:org_id>/summary")
@public
def get_summary(org_id: int):
    """What an org is and what is coming up, or what it held last when nothing is"""
    db = g.db
    org = find_org(db, org_id)
    now = datetime.now(timezone.utc)
    rows = (
        db.query(
            EventOccurrence.event_id,
            EventOccurrence.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            EventOccurrence.description,
            Event.event_timezone,
            Event.guest_list,
            Event.is_listed,
            Event.poster,
            Event.picture,
            RecurrenceRule.frequency,
            RecurrenceRule.interval,
        )
        .join(EventOccurrence.event)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .outerjoin(RecurrenceRule, RecurrenceRule.event_id == Event.id)
        .filter(
            EventOccurrence.org_id == org_id,
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            listed_for(),
            EventOccurrence.end_datetime >= now - RECENT,
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        .all()
    )
    upcoming, past = group_series(rows, how_events_repeat(db, rows), now)
    return jsonify(
        {
            "org_id": org.id,
            "name": org.name,
            "type": org.type,
            "description": org.description,
            "tags": org.tags or [],
            "website": org.website,
            "join_url": org.join_url,
            **host_standing(
                db, org_id, "TartanConnect" if on_tartanconnect(org) else None
            ),
            "logo": org.logo_url,
            "is_open": any(is_for_everyone(row.description) for row in rows),
            "upcoming": upcoming,
            "past": [] if upcoming else past,
        }
    )


@orgs_bp.get("/organizations/<int:org_id>/free-times")
def get_free_times(org_id: int):
    """When the followers of a host are free in the seven days from `start`, for something of `minutes`. Only for those who run it, and null with too few followers."""
    start = day_arg("start")
    minutes = request.args.get("minutes", type=int)
    if not start or not minutes or not 0 < minutes <= 24 * 60:
        abort(400, "start must be a date, minutes 1 to 1440")
    admin = org_admin_record(g.db, org_id)
    if admin is None or admin.role not in ORG_ROLES:
        abort(403)
    return jsonify(free_times(g.db, org_id, start, minutes))


@orgs_bp.post("/organizations/<int:org_id>/categories")
def create_category(org_id: int):
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    find_org(db, org_id)
    name = body().get("name")
    if not isinstance(name, str) or not name.strip():
        abort(400, "Missing category name")
    category = Category(org_id=org_id, name=name.strip())
    db.add(category)
    db.commit()
    return jsonify({"category_id": category.id}), 201


@orgs_bp.delete("/organizations/<int:org_id>/categories/<int:category_id>")
def delete_category(org_id: int, category_id: int):
    """With its events, linked calendars and the people who only had this one."""
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    events = select(Event.id).where(
        Event.category_id == category_id, Event.org_id == org_id
    )
    if db.scalar(events.where(IS_CLASS).limit(1)) and not is_site_admin():
        abort(403, "Only a site admin can delete classes")
    remember_canceled(db, db.scalars(events))
    if not db.query(Category).filter_by(id=category_id, org_id=org_id).delete():
        abort(404, "Category not found")
    db.commit()
    return "", 204
