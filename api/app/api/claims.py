from datetime import datetime, timezone

from flask import Blueprint, g, jsonify
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.request import body
from app.models.claim import runs_whole_org
from app.models.hosts import held_by
from app.models.limits import count_claim
from app.models.models import Admin, Claim, Organization, User
from app.models.organization import first_category
from app.services.updates import lines_move, tell_asked, tell_decided, tell_invites
from app.utils.auth import (
    can_manage_org,
    forbidden,
    is_site_admin,
    me,
    org_admin_record,
)
from scraper.tartanconnect_groups import name_key

claims_bp = Blueprint("claims", __name__)

MAX_NAME_LENGTH = 200
MAX_NOTE_LENGTH = 500
NOT_A_PERSON = "Only the student runs their own page"


def _bad(message: str):
    return jsonify({"error": message}), 400


def _text(value, max_length: int) -> str | None:
    if not isinstance(value, str) or len(value) > max_length:
        return None
    return " ".join(value.split()) or None


def _taken(db, name: str):
    """The answer when a host has this name in any spelling, as the TartanConnect import compares them."""
    key = name_key(name)
    for org in db.query(Organization.id, Organization.name, Organization.type):
        if name_key(org.name) == key:
            return jsonify(
                {
                    "error": f"{org.name} is already on CMU Cal",
                    "org": {"id": org.id, "name": org.name, "type": org.type},
                }
            ), 409
    return None


@claims_bp.post("/claims")
def create_claim():
    """Asks to run a host: {"org_id", "note"}, or {"name", "kind": "club", "note"} for a club that is not here yet."""
    data = body()
    note = _text(data.get("note"), MAX_NOTE_LENGTH)
    if not note:
        return _bad(f"note must have 1 to {MAX_NOTE_LENGTH} characters")
    claim = Claim(user_id=me().id, note=note)

    db = g.db
    if data.get("org_id") is None:
        if data.get("kind") != "club":
            return _bad("Only a club can be added")
        name = _text(data.get("name"), MAX_NAME_LENGTH)
        if not name:
            return _bad(f"name must have 1 to {MAX_NAME_LENGTH} characters")
        if taken := _taken(db, name):
            return taken
        claim.name, claim.kind = name, "club"
    else:
        org_id = data["org_id"]
        if type(org_id) is not int:
            return _bad("org_id must be an integer")
        org = db.get(Organization, org_id)
        if not org:
            return jsonify({"error": "Organization not found"}), 404
        if org.type == "PERSON":
            return forbidden(NOT_A_PERSON)
        admin = org_admin_record(db, org_id)
        if admin and admin.category_id is None:
            return jsonify({"error": "You already manage this page"}), 409
        claim.org_id = org_id

    db.add(claim)
    try:
        db.flush()
        count_claim(db, claim.org_id)
        tell_asked(db, claim, me())
        db.commit()
    except IntegrityError:
        db.rollback()
        return jsonify({"error": "You already sent a request"}), 409
    return jsonify({"id": claim.id}), 201


@claims_bp.get("/claims")
def get_claims():
    """The open claims that the caller may decide, oldest first"""
    query = (
        select(Claim, User, Organization.name)
        .join(User, User.id == Claim.user_id)
        .outerjoin(Organization, Organization.id == Claim.org_id)
        .where(Claim.status == "pending")
        .order_by(Claim.id)
    )
    if not is_site_admin():
        query = query.where(
            Claim.org_id.in_(
                select(Admin.org_id).where(
                    Admin.user_id == me().id, Admin.role == "admin", runs_whole_org()
                )
            )
        )
    return jsonify(
        [
            {
                "id": claim.id,
                "org_id": claim.org_id,
                "host": org_name or claim.name,
                "name": " ".join(filter(None, (user.fname, user.lname))) or None,
                "email": user.email,
                "note": claim.note,
                "sent": claim.created_at.isoformat(),
            }
            for claim, user, org_name in g.db.execute(query)
        ]
    )


@claims_bp.post("/claims/<int:claim_id>")
def decide_claim(claim_id: int):
    """{"approve": bool}. Approving makes the person an admin of the whole host, who can add others, and creates it when it is new."""
    data = body()
    if not isinstance(data.get("approve"), bool):
        return _bad("approve must be true or false")

    db = g.db
    claim = db.get(Claim, claim_id, with_for_update=True)
    if not claim:
        return jsonify({"error": "Claim not found"}), 404
    if not can_manage_org(db, claim.org_id):
        return forbidden()
    if claim.status != "pending":
        return jsonify({"error": f"This request was already {claim.status}"}), 409

    if data["approve"]:
        org = claim.org_id and db.get(Organization, claim.org_id)
        if org and org.type == "PERSON":
            return forbidden(NOT_A_PERSON)
        if claim.org_id is None:
            if taken := _taken(db, claim.name):
                return taken
            org = Organization(name=claim.name, type="CLUB")
            db.add(org)
            db.flush()
            claim.org_id = org.id
        # Events need a category, and imported clubs may have none.
        first_category(db, claim.org_id)
        with lines_move(db, held_by([claim.org_id]), me()):
            db.merge(
                Admin(
                    user_id=claim.user_id,
                    org_id=claim.org_id,
                    role="admin",
                    category_id=None,
                )
            )
    claim.status = "approved" if data["approve"] else "declined"
    claim.decided_by = me().id
    claim.decided_at = datetime.now(timezone.utc)
    tell_decided(db, claim, me())
    if data["approve"]:
        tell_invites(db, claim)
    db.commit()
    return "", 204
