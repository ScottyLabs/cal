from sqlalchemy import exists, select

from app.models.models import Admin, Claim, User
from app.utils.auth import ORG_ROLES, current_user, org_admin_record


def runs_whole_org():
    return Admin.role.in_(ORG_ROLES) & Admin.category_id.is_(None)


def managed_org_ids():
    """The hosts run by their own people. Someone who was added but never signed in does not count."""
    return (
        select(Admin.org_id)
        .join(User, User.id == Admin.user_id)
        .where(runs_whole_org(), User.oidc_sub.isnot(None))
    )


def host_standing(db, org_id: int, source: str | None) -> dict:
    """Who keeps a host's page right, and what the caller has to do with it. `source` is where its information comes from."""
    user = current_user()
    return {
        "managed": db.scalar(
            select(exists(managed_org_ids().where(Admin.org_id == org_id)))
        ),
        "source": source,
        "yours": org_admin_record(db, org_id) is not None,
        "claimed": user is not None
        and db.scalar(
            select(
                exists().where(
                    Claim.user_id == user.id,
                    Claim.org_id == org_id,
                    Claim.status == "pending",
                )
            )
        ),
    }
