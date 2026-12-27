from sqlalchemy import exists, select

from app.models.models import Admin, Claim, User
from app.utils.auth import ORG_ROLES, current_user


def runs_whole_org():
    return Admin.role.in_(ORG_ROLES) & Admin.category_id.is_(None)


def managed_org_ids():
    """The hosts run by their own people. Someone who was added but never signed in does not count."""
    return (
        select(Admin.org_id)
        .join(User, User.id == Admin.user_id)
        .where(runs_whole_org(), User.oidc_sub.isnot(None))
    )


def is_managed(db, org_id: int | None) -> bool:
    return db.scalar(select(exists(managed_org_ids().where(Admin.org_id == org_id))))


def host_standing(db, org_id: int, source: str | None) -> dict:
    """Who keeps a host's page right, and what the caller has to do with it. `source` is where its information comes from."""
    user = current_user()
    user_id = user and user.id
    last = (
        select(Claim.status)
        .where(Claim.user_id == user_id, Claim.org_id == org_id)
        .order_by(Claim.id.desc())
        .limit(1)
    )
    managed, yours, status = db.execute(
        select(
            exists(managed_org_ids().where(Admin.org_id == org_id)),
            exists().where(Admin.user_id == user_id, Admin.org_id == org_id),
            last.scalar_subquery(),
        )
    ).one()
    return {
        "managed": managed,
        "source": source,
        "yours": yours,
        "claimed": status == "pending",
        "declined": status == "declined",
    }
