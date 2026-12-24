# app/models/admin.py


from app.models.models import Admin


def create_admin(
    db, org_id: int, user_id: int, role: str = "admin", category_id: int | None = None
):
    """
    Create a new admin in the database.

    Args:
        db: Database session.
        org_id: ID of the organization.
        user_id: ID of the user.

    Returns:
        The created Admin object.
    """
    admin = Admin(org_id=org_id, user_id=user_id, role=role, category_id=category_id)
    db.add(admin)
    return admin


def get_admin_by_org_and_user(db, org_id: int, user_id: int):
    """
    Retrieve an admin by organization ID and user ID.
    Args:
        db: Database session.
        org_id: ID of the organization.
        user_id: ID of the user.
    Returns:
        The Admin object if found, otherwise None.
    """
    return (
        db.query(Admin).filter(Admin.org_id == org_id, Admin.user_id == user_id).first()
    )
