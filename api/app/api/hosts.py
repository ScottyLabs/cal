"""The second host of an event: asking one, and its answer."""

import re
from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify
from sqlalchemy import exists, or_, select

from app.api.events import find_edited
from app.api.organizations import find_org
from app.api.request import body
from app.models.going import day_of
from app.models.models import (
    Admin,
    EventHost,
    EventOccurrence,
    Organization,
    User,
)
from app.models.organization import own_host
from app.models.user import get_user_by_email, name_of
from app.services.host_emails import asked_today, tell_host_asked
from app.utils.auth import (
    ANDREW_DOMAIN,
    can_answer_for,
    can_edit_category,
    can_edit_event,
    is_site_admin,
    me,
)

hosts_bp = Blueprint("hosts", __name__)

ASKED_PER_DAY = 5


def _asked(db) -> Organization:
    """Whom the body names: {"org_id"}, or {"andrew_id"} for a person."""
    data = body()
    org_id, andrew_id = data.get("org_id"), data.get("andrew_id")
    if type(org_id) is int:
        return find_org(db, org_id)
    if not isinstance(andrew_id, str) or not re.fullmatch(
        r"[A-Za-z0-9]{2,20}", andrew_id
    ):
        abort(400, "org_id or andrew_id must say who")
    # Also someone who never signed in, so that this does not tell who has.
    email = f"{andrew_id.lower()}@{ANDREW_DOMAIN}"
    user = get_user_by_email(db, email)
    if not user:
        user = User(email=email)
        db.add(user)
        db.flush()
    return own_host(db, user)


@hosts_bp.put("/events/<int:event_id>/host")
def ask_host(event_id: int):
    """Asks a second host, in place of any other. It holds the event once it agrees, or at once if the caller can answer for it."""
    db = g.db
    event = find_edited(db, event_id, lock=True)
    # Only the first host chooses whom it holds an event with.
    if not can_edit_category(db, event.org_id, event.category_id):
        abort(403)
    host = _asked(db)
    if host.id == event.org_id:
        abort(409, "This is the host of the event already")
    second = event.second
    if not second or second.org_id != host.id:
        agreed = can_answer_for(db, host)
        # Each gets an email.
        if not agreed and asked_today(db, event) >= ASKED_PER_DAY:
            abort(429, f"You can ask {ASKED_PER_DAY} hosts a day for one event")
        db.merge(EventHost(event_id=event_id, org_id=host.id, agreed=agreed))
        if not agreed:
            tell_host_asked(db, event, host, me())
        db.commit()
    return "", 204


def _find_second(db, event_id: int) -> EventHost:
    second = db.get(EventHost, event_id, with_for_update=True)
    if not second:
        abort(404, "Nobody was asked to host this event")
    return second


@hosts_bp.post("/events/<int:event_id>/host")
def agree(event_id: int):
    db = g.db
    second = _find_second(db, event_id)
    if not can_answer_for(db, second.org):
        abort(403)
    second.agreed = True
    if second.org.type == "PERSON":
        # It can be from before they signed in, when we only knew their Andrew ID.
        second.org.person_name = name_of(me())
    db.commit()
    return "", 204


@hosts_bp.delete("/events/<int:event_id>/host")
def leave(event_id: int):
    """Says no, stops hosting, or takes the second host off. Either of the two can."""
    db = g.db
    second = _find_second(db, event_id)
    if not can_answer_for(db, second.org) and not can_edit_event(db, second.event):
        abort(403)
    db.delete(second)
    db.commit()
    return "", 204


@hosts_bp.get("/me/host-requests")
def get_host_requests():
    """The events that the caller can agree to host, soonest first. Site admins answer for clubs and courses that nobody runs yet."""
    db = g.db
    mine = exists().where(
        Admin.org_id == EventHost.org_id,
        Admin.user_id == me().id,
        Admin.category_id.is_(None),
    )
    nobody = ~exists().where(Admin.org_id == EventHost.org_id)
    dates = db.scalars(
        select(EventOccurrence)
        .join(EventHost, EventHost.event_id == EventOccurrence.event_id)
        .where(
            ~EventHost.agreed,
            or_(mine, nobody) if is_site_admin() else mine,
            EventOccurrence.end_datetime > datetime.now(timezone.utc),
        )
        .distinct(EventOccurrence.event_id)
        .order_by(EventOccurrence.event_id, EventOccurrence.start_datetime)
    )
    return jsonify(
        [
            {
                "event_id": date.event_id,
                "day": day_of(
                    date.start_datetime, date.event.event_timezone
                ).isoformat(),
                "title": date.title,
                "host": date.event.org.name,
                "org_id": date.event.second.org_id,
                "is_you": date.event.second.org.type == "PERSON",
            }
            for date in sorted(dates, key=lambda date: date.start_datetime)
        ]
    )
