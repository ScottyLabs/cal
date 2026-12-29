"""The people who run a host."""

from flask import Blueprint, abort, g, jsonify

from app.api.claims import NOT_A_PERSON
from app.api.organizations import find_org
from app.api.request import body, short_list
from app.models.hosts import held_by
from app.models.models import Admin, Category, User
from app.models.user import andrew_id_of, get_user_by_email, name_of
from app.services.updates import lines_move, tell_added
from app.utils.auth import (
    CMU_EMAIL_DOMAINS,
    ORG_ROLES,
    can_manage_org,
    is_org_member,
    me,
)

people_bp = Blueprint("people", __name__)

MOST_AT_ONCE = 100


def _role(data: dict, otherwise: str | None) -> str:
    role = data.get("role") or otherwise
    if role not in ORG_ROLES:
        abort(400, f"role must be one of {list(ORG_ROLES)}")
    return role


def _find(db, org_id: int, user_id: int, can_be_own: bool = False) -> Admin:
    admin = db.get(Admin, (user_id, org_id))
    is_own = can_be_own and admin is not None and user_id == me().id
    if not is_own and not can_manage_org(db, org_id):
        abort(403)
    if not admin:
        abort(404, "Admin not found")
    return admin


def _keep_an_admin(db, admin: Admin) -> None:
    """Someone has to be left who can manage the people."""
    admins = (
        db.query(Admin.user_id)
        .filter(
            Admin.org_id == admin.org_id,
            Admin.role == "admin",
            Admin.category_id.is_(None),
        )
        .with_for_update()
        .all()
    )
    if [user_id for (user_id,) in admins] == [admin.user_id]:
        abort(409, "The org needs at least one admin of the whole org")


@people_bp.get("/organizations/<int:org_id>/people")
def get_people(org_id: int):
    db = g.db
    if not is_org_member(db, org_id):
        abort(403)
    rows = (
        db.query(Admin, User)
        .join(User, User.id == Admin.user_id)
        .filter(Admin.org_id == org_id)
        .order_by(Admin.created_at, Admin.user_id)
    )
    return jsonify(
        [
            {
                "user_id": admin.user_id,
                "name": name_of(user),
                "andrew_id": andrew_id_of(user),
                "has_account": user.oidc_sub is not None,
                "role": admin.role,
                "category_id": admin.category_id,
            }
            for admin, user in rows
        ]
    )


@people_bp.post("/organizations/<int:org_id>/people")
def add_people(org_id: int):
    """Everyone in `emails`, a list, with one `role` for the whole org. Someone who never signed in gets it when they do."""
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    if find_org(db, org_id).type == "PERSON":
        abort(403, NOT_A_PERSON)
    data = body()
    role = _role(data, "admin")
    emails = short_list(data, "emails", str, MOST_AT_ONCE)
    emails = list(dict.fromkeys(filter(None, (e.strip().lower() for e in emails))))
    if not emails:
        abort(400, "No emails provided")
    # Only a CMU address can ever sign in and claim the row.
    if invalid := [e for e in emails if e.partition("@")[2] not in CMU_EMAIL_DOMAINS]:
        abort(400, f"Not a CMU email: {', '.join(invalid)}")

    already = []
    with lines_move(db, held_by([org_id]), me()):
        for email in emails:
            user = get_user_by_email(db, email)
            if not user:
                user = User(email=email)
                db.add(user)
                db.flush()
            if db.get(Admin, (user.id, org_id)):
                already.append(email)
            else:
                admin = Admin(org_id=org_id, user_id=user.id, role=role)
                db.add(admin)
                tell_added(db, admin, me())
    db.commit()
    return jsonify({"already": already}), 201


@people_bp.patch("/organizations/<int:org_id>/people/<int:user_id>")
def update_person(org_id: int, user_id: int):
    """Their `role` and `category_id`, where null means the whole org."""
    db = g.db
    admin = _find(db, org_id, user_id)
    data = body()
    role = _role(data, admin.role)
    category_id = data.get("category_id", admin.category_id)
    if not isinstance(category_id, int | None):
        abort(400, "category_id must be an integer")
    if (
        category_id is not None
        and not db.query(Category).filter_by(id=category_id, org_id=org_id).first()
    ):
        abort(400, "Category does not belong to that org")
    if role != "admin" or category_id is not None:
        _keep_an_admin(db, admin)
    is_promoted = role == "admin" and admin.role != role and category_id is None
    with lines_move(db, held_by([org_id]), me()):
        admin.role = role
        admin.category_id = category_id
    if is_promoted:
        tell_added(db, admin, me())
    db.commit()
    return jsonify({"role": role, "category_id": category_id})


@people_bp.delete("/organizations/<int:org_id>/people/<int:user_id>")
def remove_person(org_id: int, user_id: int):
    """Anyone can leave."""
    db = g.db
    admin = _find(db, org_id, user_id, can_be_own=True)
    _keep_an_admin(db, admin)
    with lines_move(db, held_by([org_id]), me()):
        db.delete(admin)
    db.commit()
    return "", 204
