from app.models.admin import create_admin, get_admin_by_org_and_user
from app.models.category import create_category
from app.models.models import Category, Organization, User
from app.models.user import name_of


def create_organization(
    db, name: str, description: str | None = None, type: str | None = None
):
    """
    Create a new organization in the database.

    Args:
        db: Database session.
        name: Name of the organization.
        description: Description of the organization (optional).

    Returns:
        The created Organization object.
    """
    org = Organization(name=name, description=description, type=type)
    db.add(org)
    return org


def own_host_name(user_id: int) -> str:
    return f"person {user_id}"


def own_host(db, user: User) -> Organization:
    """The host of the events that someone holds under their own name, made the first time."""
    # Two first events at once would both make it.
    db.query(User.id).filter(User.id == user.id).with_for_update(key_share=True).one()
    unique_name = own_host_name(user.id)
    host = get_organization_by_name(db, unique_name)
    if not host:
        host = Organization(
            unique_name=unique_name, person_name=name_of(user), type="PERSON"
        )
        db.add(host)
        db.flush()
        create_admin(db, org_id=host.id, user_id=user.id)
        create_category(db, org_id=host.id, name="Main")
        db.flush()
    return host


def default_category_id(db, org_id: int, user: User) -> int:
    """Where an event of this host goes when nobody says: the first category, or the only one an admin has."""
    admin = get_admin_by_org_and_user(db, org_id, user.id)
    if admin and admin.category_id:
        return admin.category_id
    category = db.query(Category).filter_by(org_id=org_id).order_by(Category.id).first()
    if not category:
        category = create_category(db, org_id=org_id, name="Main")
        db.flush()
    return category.id


def get_organization_by_name(db, name: str):
    """
    Retrieve an organization by its name, which for a person is not the one shown.
    Args:
        db: Database session.
        name: Name of the organization.
    Returns:
        The Organization object if found, otherwise None.
    """
    return db.query(Organization).filter(Organization.unique_name == name).first()
