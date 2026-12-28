# app/models/user.py
from sqlalchemy import func, or_

from app.models.models import User


def name_of(user: User) -> str:
    """Their name, or their Andrew ID when CMU did not give us one."""
    names = [name for name in (user.fname, user.lname) if name]
    return " ".join(names) or andrew_id_of(user)


def short_name_of(user: User) -> str:
    """ "Amy B.", for a screen that anyone can read."""
    if not user.fname:
        return andrew_id_of(user)
    return f"{user.fname} {user.lname[0]}." if user.lname else user.fname


def andrew_id_of(user: User) -> str:
    return user.andrew_id or user.email.split("@")[0]


def get_user_by_email(db, email: str):
    """Also someone who signed in with an alias, by their Andrew ID. A person can have an older account that they never signed in to since."""
    email = email.strip().lower()
    name, _, domain = email.partition("@")
    is_theirs = func.lower(func.trim(User.email)) == email
    if domain == "andrew.cmu.edu":
        is_theirs = or_(is_theirs, User.andrew_id == name)
    return (
        db.query(User)
        .filter(is_theirs)
        .order_by(User.oidc_sub.is_(None), User.created_at.asc(), User.id.asc())
        .first()
    )


def update_user_calendar_id(user, calendar_id):
    user.calendar_id = calendar_id
    return user
