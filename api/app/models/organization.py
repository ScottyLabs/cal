from app.models.models import Admin, Category, Organization, User
from app.models.user import name_of


def own_host_name(user_id: int) -> str:
    return f"person {user_id}"


def own_host(db, user: User) -> Organization:
    """The host of the events that someone holds under their own name, made the first time."""
    # Two first events at once would both make it.
    db.query(User.id).filter(User.id == user.id).with_for_update(key_share=True).one()
    host = find_own_host(db, user.id)
    if not host:
        host = Organization(
            unique_name=own_host_name(user.id), person_name=name_of(user), type="PERSON"
        )
        db.add(host)
        db.flush()
        db.add(Admin(org_id=host.id, user_id=user.id, role="admin"))
        first_category(db, host.id)
    return host


def find_own_host(db, user_id: int) -> Organization | None:
    name = own_host_name(user_id)
    return db.query(Organization).filter_by(unique_name=name).first()


def first_category(db, org_id: int) -> Category:
    """Every event is in a category of its host. One without any gets its first."""
    category = db.query(Category).filter_by(org_id=org_id).order_by(Category.id).first()
    if not category:
        category = Category(org_id=org_id, name="Main")
        db.add(category)
        db.flush()
    return category


def default_category_id(db, org_id: int, user: User) -> int:
    """Where an event of this host goes when nobody says: the first category, or the only one an admin has."""
    admin = db.get(Admin, (user.id, org_id))
    return admin and admin.category_id or first_category(db, org_id).id
