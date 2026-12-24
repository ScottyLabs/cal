"""The person who is signed in."""

from flask import Blueprint, abort, g, jsonify
from sqlalchemy import or_

from app.api.request import body
from app.models.models import Admin, Category, Feedback, Organization
from app.utils.auth import ORG_ROLES, current_user, is_site_admin

me_bp = Blueprint("me", __name__)

MAX_FEEDBACK_LENGTH = 2000


@me_bp.get("/me")
def get_me():
    user = current_user()
    return jsonify(
        {
            "id": user.id,
            "email": user.email,
            "fname": user.fname,
            "lname": user.lname,
            "calendar_id": user.calendar_id,
            "is_site_admin": is_site_admin(),
        }
    )


def _run_by_me(query):
    """Of what the caller runs, besides their own events."""
    return query.filter(
        Admin.user_id == current_user().id,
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
    """Where the caller can put an event, by the same rule as can_edit_category"""
    rows = _run_by_me(
        g.db.query(Category, Organization.name)
        .join(Organization, Organization.id == Category.org_id)
        .join(Admin, Admin.org_id == Category.org_id)
    ).filter(or_(Admin.category_id.is_(None), Admin.category_id == Category.id))
    return jsonify(
        [
            {
                "id": category.id,
                "name": category.name,
                "org_id": category.org_id,
                "organization_name": name,
            }
            for category, name in rows.order_by(Organization.name, Category.id)
        ]
    )


@me_bp.post("/feedback")
def send_feedback():
    db = g.db
    data = body()
    message, page = data.get("message"), data.get("page")
    if not isinstance(message, str) or not message.strip():
        abort(400, "Missing message")
    if len(message) > MAX_FEEDBACK_LENGTH:
        abort(400, "Message is too long")
    if not isinstance(page, str) or not page:
        abort(400, "Missing page")
    db.add(Feedback(user_id=current_user().id, message=message.strip(), page=page))
    db.commit()
    return "", 204
