"""One host, a club, course or person: its page and what it says."""

import re
from collections import Counter
from datetime import date, datetime, timedelta, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import select

from app.api.request import body, day_arg, short_list
from app.models.cancellation import remember_canceled
from app.models.check_in import attendance
from app.models.claim import host_standing
from app.models.dates import dates_of
from app.models.event_page import host_to_dict
from app.models.free_times import free_times
from app.models.going import crowds, how_events_repeat, load_answers
from app.models.hosts import held_by, other_host
from app.models.models import (
    Admin,
    Event,
    EventOccurrence,
    Organization,
)
from app.models.organization import count_followers, find_host
from app.models.series import group_series
from app.models.suggestions import is_for_everyone
from app.services.updates import lines_move, tell_taken_down
from app.utils.auth import (
    ORG_ROLES,
    can_manage_org,
    current_user,
    is_site_admin,
    listed_for,
    me,
    org_admin_record,
    public,
)
from app.utils.text import course_in
from scraper.tartanconnect_groups import BASE_URL as TARTANCONNECT_URL

MAX_DESCRIPTION = 2000
MAX_NAME_LENGTH = 200
MAX_TAGS = 20
# Of a club that was added here. All others have them from where they come from.
OF_ITS_OWN = {"name", "tags", "join_url"}

orgs_bp = Blueprint("organizations", __name__)

# How far back an org's events still say something about it.
RECENT = timedelta(days=180)
MOST_OF_ANOTHER = 3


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
    """What the page says: its `website`, of a club also its `description`, and of one that no import knows its `name`, `tags` and `join_url`. An import fills in only what is empty here."""
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    org = find_org(db, org_id)
    data = body()
    texts = {
        name: str(data.get(name) or "").strip()
        for name in ("description", "website", "join_url", "name")
        if name in data
    }
    if data.keys() & OF_ITS_OWN and (org.type != "CLUB" or on_tartanconnect(org)):
        abort(400, f"{', '.join(sorted(OF_ITS_OWN))} come from TartanConnect")
    if len(texts.get("description", "")) > MAX_DESCRIPTION:
        abort(400, f"description can have at most {MAX_DESCRIPTION} characters")
    for name in ("website", "join_url"):
        link = texts.get(name)
        if link and not re.fullmatch(r"https?://[^\s<>\"]{1,500}", link):
            abort(400, f"{name} must be a link")
    if (name := texts.pop("name", None)) is not None and name != org.name:
        if not 0 < len(name) <= MAX_NAME_LENGTH:
            abort(400, f"name must have 1 to {MAX_NAME_LENGTH} characters")
        if (same := find_host(db, name)) and same.id != org_id:
            abort(409, f"{same.name} is already on CMU Cal")
        org.name = name
    if "tags" in data:
        org.tags = [tag[:60] for tag in short_list(data, "tags", str, MAX_TAGS)]
    for name, text in texts.items():
        setattr(org, name, text or None)
    db.commit()
    return "", 204


@orgs_bp.delete("/organizations/<int:org_id>")
def delete_organization(org_id: int):
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    comes_back = is_imported(find_org(db, org_id))
    if comes_back and not is_site_admin():
        abort(403, "Only a site admin can delete a page that is imported")
    events = db.scalars(select(Event.id).where(Event.org_id == org_id))
    canceled = remember_canceled(db, events)
    # The database deletes everything in the org; the session would try to null its keys instead.
    with lines_move(db, held_by([org_id]), me()):
        db.query(Organization).filter_by(id=org_id).delete()
    # The next import adds its events again. Site admins mostly clean up, while its own people mean it.
    if not comes_back:
        tell_taken_down(db, canceled, me(), is_sure=not is_site_admin())
    db.commit()
    return "", 204


@orgs_bp.get("/organizations/<int:org_id>/summary")
@public
def get_summary(org_id: int):
    """What an org is and what is coming up beside its classes, or what it held last when nothing is. Its own people get both, with events that are only for people with the link, and how many go to each."""
    db = g.db
    org = find_org(db, org_id)
    standing = host_standing(
        db, org_id, "TartanConnect" if on_tartanconnect(org) else None
    )
    # Most people who look do not run it, which is known by now.
    admin = org_admin_record(db, org_id) if standing["yours"] else None
    now = datetime.now(timezone.utc)
    dates = dates_of(
        db,
        held_by([org_id]),
        listed_for(current_user()),
        ~Event.is_class,
        first=now - RECENT,
    )
    if org.type == "PERSON" and not admin and not dates:
        # Or counting through the numbers would give the name of everyone who ever hosted.
        abort(404, "Organization not found")
    upcoming, past = group_series(dates, how_events_repeat(db, dates), now)
    events = {date_.event_id: date_.event for date_ in dates}
    for series in upcoming + past:
        series["cohost"] = other_host(events[series["event_id"]], org_id)
    if admin:
        _count_going(db, events, admin, upcoming)
        _count_past(db, dates, admin, past)
    said = crowds(db, Event.id.in_({series["event_id"] for series in upcoming}))
    for series in upcoming:
        day = date.fromisoformat(series["day"])
        series["crowd"] = said.get((series["event_id"], day))
    is_course = org.type == "COURSE"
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
            "is_open": any(
                is_for_everyone(event.audience) for event in events.values()
            ),
            "upcoming": upcoming,
            "past": past if admin or not upcoming else [],
            **({"others": _of_others(db, org, now)} if is_course else {}),
            "followers": count_followers(db, org_id) if admin else None,
        }
    )


def _of_others(db, course: Organization, now: datetime) -> list[dict]:
    """What clubs hold for a course, and for people who are signed in also students: it has the number of the course in its title, like tutoring. Anyone can write that, so each says who holds it, and one host can only have a few."""
    number = course.name.split(" ")[0]
    types = ["CLUB", "GROUP", *(["PERSON"] if current_user() else [])]
    dates = dates_of(
        db,
        Organization.type.in_(types),
        Event.title.regexp_match(rf"\y{number.replace('-', '-?')}\y"),
        ~held_by([course.id]),
        listed_for(),
        ~Event.is_class,
        first=now,
    )
    dates = [date_ for date_ in dates if course_in(date_.event.title) == number]
    upcoming, _ = group_series(dates, how_events_repeat(db, dates), now)
    events = {date_.event_id: date_.event for date_ in dates}
    held: Counter[int] = Counter()
    found = []
    for series in upcoming:
        host = events[series["event_id"]].org
        held[host.id] += 1
        if held[host.id] <= MOST_OF_ANOTHER:
            cohost = other_host(events[series["event_id"]], host.id)
            found.append({**series, "host": host_to_dict(host), "cohost": cohost})
    return found


def _count_going(
    db, events: dict[int, Event], admin: Admin, upcoming: list[dict]
) -> None:
    """Adds to each of them how many go on its next date, wait for a spot, and could. Not outside the category of someone who runs only that."""
    in_line = load_answers(db, [series["event_id"] for series in upcoming])
    for series in upcoming:
        event = events[series["event_id"]]
        if admin.category_id not in (None, event.category_id):
            continue
        day = date.fromisoformat(series["day"]) if event.recurrence_rules else None
        people = len(in_line(event.id, day))
        going = min(people, event.spots or people)
        series["people"] = {
            "going": going,
            "waiting": people - going,
            "spots": event.spots,
            "is_listed": event.is_listed,
        }


def _count_past(
    db, dates: list[EventOccurrence], admin: Admin, past: list[dict]
) -> None:
    """Adds to each of them how many were there the last time."""
    last = {(series["event_id"], series["start_datetime"]): series for series in past}
    shown = [
        date_
        for date_ in dates
        if (date_.event_id, date_.start_datetime.isoformat()) in last
        and admin.category_id in (None, date_.event.category_id)
    ]
    for (event_id, day), count in attendance(db, shown).items():
        for series in past:
            if (series["event_id"], series["day"]) == (event_id, day.isoformat()):
                series |= count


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
