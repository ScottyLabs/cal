"""The person who is signed in."""

import logging
import re
from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, g, jsonify, session
from sqlalchemy import any_, literal, or_, select

from app.api.request import body
from app.models.event_page import find_date
from app.models.models import Admin, Category, Event, Feedback, Organization, User
from app.models.organization import own_host_name
from app.models.user import name_of
from app.services.account import delete_account
from app.services.email import is_on
from app.services.google_service import (
    begin_sync,
    end_sync,
    fetch_user_credentials,
    remove_calendar,
    revoke_user_google_credentials,
)
from app.services.updates import tell_problem
from app.utils.auth import ORG_ROLES, can_open, is_site_admin, me
from app.utils.date import parse_day

log = logging.getLogger(__name__)

me_bp = Blueprint("me", __name__)

MAX_FEEDBACK_LENGTH = 2000
MAX_PAGE_LENGTH = 2000
FEEDBACK_A_DAY = 20
# Site admins get a link to it. The second one is a report, as the web app writes it.
PAGE = re.compile(r"/(?![/\\\s]).*|event \d+, .+, \d{4}-\d\d-\d\d", re.DOTALL)


@me_bp.get("/me")
def get_me():
    """`has_email`: whether any email is sent at all. `host_id`: the host of what they hold under their own name, once there is something."""
    user = me()
    own = select(Event.org_id).join(Organization, Organization.id == Event.org_id)
    is_own = Organization.unique_name == own_host_name(user.id)
    return jsonify(
        {
            "id": user.id,
            "email": user.email,
            "fname": user.fname,
            "lname": user.lname,
            "calendar_id": user.calendar_id,
            "is_site_admin": is_site_admin(),
            "has_email": is_on(),
            "host_id": g.db.scalar(own.where(is_own).limit(1)),
        }
    )


@me_bp.delete("/me")
def delete_me():
    """The account of the caller, and what is about them. The calendar that we made in their Google account goes first, if that is connected: without it we could not get there any more."""
    db, user = g.db, me()
    user_id = user.id
    credentials = fetch_user_credentials()
    since = begin_sync(db, user_id, or_again=False)
    if not since:
        abort(409, "Google Calendar is syncing. Try again in a minute.")
    try:
        db.refresh(user)
        if credentials and user.calendar_id:
            calendar_id = user.calendar_id
            db.commit()
            try:
                remove_calendar(credentials, calendar_id)
            except Exception:
                log.exception("Could not remove a calendar from Google")
                abort(502, "Could not remove the calendar from Google")
        delete_account(db, user)
        db.commit()
    finally:
        end_sync(db, user_id, since, has_failed=True)
    try:
        revoke_user_google_credentials()
    except Exception:
        log.exception("Could not disconnect Google from an account that was deleted")
    session.clear()
    return "", 204


def _run_by_me(query):
    """Of what the caller runs, besides their own events."""
    return query.filter(
        Admin.user_id == me().id,
        Admin.role.in_(ORG_ROLES),
        Organization.type.is_distinct_from("PERSON"),
    )


@me_bp.get("/me/organizations")
def get_my_organizations():
    """The clubs and courses the caller helps to run, by name"""
    orgs = _run_by_me(
        g.db.query(Organization).join(Admin, Admin.org_id == Organization.id)
    )
    return jsonify(
        [
            {"id": org.id, "name": org.name, "type": org.type, "logo": org.logo_url}
            for org in orgs.order_by(Organization.name)
        ]
    )


@me_bp.get("/me/categories")
def get_my_categories():
    """Where the caller can put an event, by the same rule as can_edit_category. `is_last`: they hosted for this club or course the last time."""
    rows = _run_by_me(
        g.db.query(Category, Organization.name)
        .join(Organization, Organization.id == Category.org_id)
        .join(Admin, Admin.org_id == Category.org_id)
    ).filter(or_(Admin.category_id.is_(None), Admin.category_id == Category.id))
    last = g.db.scalar(
        select(Event.org_id)
        .join(Organization, Organization.id == Event.org_id)
        .where(
            literal(me().id) == any_(Event.user_edited),
            Event.source_url.is_(None),
            Event.calendar_source_id.is_(None),
            Organization.type != "PERSON",
        )
        .order_by(Event.id.desc())
        .limit(1)
    )
    return jsonify(
        [
            {
                "id": category.id,
                "name": category.name,
                "org_id": category.org_id,
                "organization_name": name,
                "is_last": category.org_id == last,
            }
            for category, name in rows.order_by(Organization.name, Category.id)
        ]
    )


@me_bp.get("/feedback")
def get_feedback():
    """What people sent that nobody has dealt with, first what is unsafe, each newest first. For site admins."""
    if not is_site_admin():
        abort(403)
    rows = (
        g.db.query(Feedback, User)
        .join(User, User.id == Feedback.user_id)
        .filter(Feedback.done_at.is_(None))
        .order_by(Feedback.is_unsafe.desc(), Feedback.id.desc())
    )
    return jsonify(
        [
            {
                "id": feedback.id,
                "message": feedback.message,
                "page": feedback.page,
                "is_unsafe": feedback.is_unsafe,
                "sent": feedback.created_at.isoformat(),
                "name": name_of(user),
                "email": user.email,
            }
            for feedback, user in rows
        ]
    )


@me_bp.post("/feedback/<int:feedback_id>/done")
def finish_feedback(feedback_id: int):
    if not is_site_admin():
        abort(403)
    db = g.db
    feedback = db.get(Feedback, feedback_id)
    if not feedback:
        abort(404, "Feedback not found")
    feedback.done_at = datetime.now(timezone.utc)
    db.commit()
    return "", 204


@me_bp.post("/feedback")
def send_feedback():
    """{"message", "page"}. With an `event_id`, `day` and `key` the people who run that event hear of it too, but not from whom. With `is_unsafe` they hear nothing, because it can be about them."""
    db = g.db
    data = body()
    message, page = data.get("message"), data.get("page")
    if not isinstance(message, str) or not message.strip():
        abort(400, "Missing message")
    if len(message) > MAX_FEEDBACK_LENGTH:
        abort(400, "Message is too long")
    if not isinstance(page, str) or not page:
        abort(400, "Missing page")
    if len(page) > MAX_PAGE_LENGTH:
        abort(400, "page is too long")
    if not PAGE.fullmatch(page):
        abort(400, "page must be a path here")
    if not isinstance(is_unsafe := data.get("is_unsafe", False), bool):
        abort(400, "is_unsafe must be true or false")
    sent = db.query(Feedback).filter(
        Feedback.user_id == me().id,
        Feedback.created_at > datetime.now(timezone.utc) - timedelta(days=1),
    )
    if sent.count() >= FEEDBACK_A_DAY:
        abort(429, "You've sent a lot today. Try again tomorrow.")
    message = message.strip()
    db.add(Feedback(user_id=me().id, message=message, page=page, is_unsafe=is_unsafe))
    if (event_id := data.get("event_id")) is not None:
        event = db.get(Event, event_id) if type(event_id) is int else None
        if not event or not can_open(db, event, data.get("key")):
            abort(404, "Event not found")
        if not is_unsafe:
            shown = find_date(event, parse_day(data.get("day")))
            tell_problem(db, event, shown, me(), message)
    db.commit()
    return "", 204
