import re

from sqlalchemy import func, select

from app.models.models import (
    Admin,
    Category,
    Organization,
    Schedule,
    ScheduleOrg,
    User,
)
from app.models.user import name_of
from scraper.tartanconnect_groups import name_key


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


def find_host(db, name: str) -> Organization | None:
    """The one that has this name in any spelling, as the TartanConnect import compares them."""
    key = name_key(name)
    for org in db.query(Organization.id, Organization.name, Organization.type):
        if name_key(org.name) == key:
            return org
    return None


def first_category(db, org_id: int) -> Category:
    """Every event is in a category of its host. One without any gets its first."""
    category = db.query(Category).filter_by(org_id=org_id).order_by(Category.id).first()
    if not category:
        category = Category(org_id=org_id, name="Main")
        db.add(category)
        db.flush()
    return category


_OFFICE_HOURS = re.compile(r"office hours|\bOH\b", re.I)


def default_category_id(db, org: Organization, user: User, title: str) -> int:
    """Where an event of this host goes when nobody says: the only category an admin has, or the first one. The first ones of a course are for its sections, which come from the Schedule of Classes."""
    admin = db.get(Admin, (user.id, org.id))
    if admin and admin.category_id:
        return admin.category_id
    if org.type != "COURSE":
        return first_category(db, org.id).id
    name = "Office Hours" if _OFFICE_HOURS.search(title) else "Events"
    category = db.query(Category).filter_by(org_id=org.id, name=name).first()
    if not category:
        category = Category(org_id=org.id, name=name)
        db.add(category)
        db.flush()
    return category.id


def count_followers(db, org_id: int) -> int:
    """In their newest schedule: everyone has one for each semester."""
    newest = select(func.max(Schedule.id)).where(Schedule.semester.isnot(None))
    followers = (
        select(func.count())
        .select_from(ScheduleOrg)
        .where(
            ScheduleOrg.org_id == org_id,
            ScheduleOrg.schedule_id.in_(newest.group_by(Schedule.user_id)),
        )
    )
    return db.scalar(followers)
