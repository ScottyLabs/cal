"""One host, a club, course or person: its page and what it says."""

import re
from datetime import date, datetime, timedelta, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import func, or_, select

from app.api.request import body, day_arg
from app.models.cancellation import remember_canceled
from app.models.claim import host_standing
from app.models.free_times import free_times
from app.models.going import how_events_repeat, load_answers
from app.models.hosts import SECOND, held_by, second_to_dict, with_second
from app.models.models import (
    Admin,
    CalendarSource,
    Event,
    EventOccurrence,
    Organization,
    RecurrenceRule,
    Schedule,
    ScheduleOrg,
)
from app.models.series import group_series
from app.models.suggestions import is_for_everyone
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
    """What an org is and what is coming up, or what it held last when nothing is. Its own people get both, with events that are only for people with the link, and how many go to each."""
    db = g.db
    org = find_org(db, org_id)
    standing = host_standing(
        db, org_id, "TartanConnect" if on_tartanconnect(org) else None
    )
    # Most people who look do not run it, which is known by now.
    admin = org_admin_record(db, org_id) if standing["yours"] else None
    now = datetime.now(timezone.utc)
    dates = (
        db.query(
            EventOccurrence.event_id,
            EventOccurrence.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.audience,
            Event.event_timezone,
            Event.guest_list,
            Event.is_listed,
            Event.category_id,
            Event.spots,
            Event.poster,
            Event.picture,
            RecurrenceRule.frequency,
            RecurrenceRule.interval,
            Organization.name.label("host"),
            Organization.logo_url,
            *SECOND,
        )
        .join(EventOccurrence.event)
        .join(Organization, Organization.id == EventOccurrence.org_id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .outerjoin(RecurrenceRule, RecurrenceRule.event_id == Event.id)
    )
    rows = (
        with_second(dates)
        .filter(
            held_by([org_id], EventOccurrence.event_id),
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            listed_for(current_user()),
            EventOccurrence.end_datetime >= now - RECENT,
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        .all()
    )
    upcoming, past = group_series(rows, how_events_repeat(db, rows), now)
    events = {row.event_id: row for row in rows}
    for series in upcoming + past:
        series["cohost"] = _other_host(events[series["event_id"]], org_id)
    if admin:
        _count_going(db, events, admin, upcoming)
    return jsonify(
        {
            "org_id": org.id,
            "name": org.name,
            "type": org.type,
            "description": org.description,
            "tags": org.tags or [],
            "website": org.website,
            "join_url": org.join_url,
            **standing,
            "logo": org.logo_url,
            "is_open": any(is_for_everyone(row.audience) for row in rows),
            "upcoming": upcoming,
            "past": past if admin or not upcoming else [],
            "followers": _count_followers(db, org_id) if admin else None,
        }
    )


def _other_host(row, org_id: int) -> dict | None:
    if row.org_id == org_id:
        return second_to_dict(row)
    return {"id": row.org_id, "name": row.host, "logo": row.logo_url}


def _count_going(db, events: dict, admin: Admin, upcoming: list[dict]) -> None:
    """Adds to each of them how many go on its next date, wait for a spot, and could. Not outside the category of someone who runs only that."""
    in_line = load_answers(db, [series["event_id"] for series in upcoming])
    for series in upcoming:
        event = events[series["event_id"]]
        if admin.category_id not in (None, event.category_id):
            continue
        day = date.fromisoformat(series["day"]) if event.frequency else None
        people = len(in_line(event.event_id, day))
        going = min(people, event.spots or people)
        series["people"] = {
            "going": going,
            "waiting": people - going,
            "spots": event.spots,
            "is_listed": event.is_listed,
        }


def _count_followers(db, org_id: int) -> int:
    """In their newest schedule: everyone has one for each semester."""
    newest = select(func.max(Schedule.id)).where(Schedule.semester.isnot(None))
    followers = (
        select(func.count())
        .select_from(ScheduleOrg)
        .where(
            ScheduleOrg.org_id == org_id,
            ScheduleOrg.schedule_id.in_(newest.group_by(Schedule.user_id)),
        )
    )
    return db.scalar(followers)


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
