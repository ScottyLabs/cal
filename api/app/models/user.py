# app/models/user.py
from sqlalchemy import func

from app.models.models import User


def name_of(user: User) -> str:
    """Their name, or their Andrew ID when CMU did not give us one."""
    names = [name for name in (user.fname, user.lname) if name]
    return " ".join(names) or user.email.split("@")[0]


def get_user_by_email(db, email: str):
    return (
        db.query(User)
        .filter(func.lower(func.trim(User.email)) == email.strip().lower())
        .order_by(User.created_at.asc(), User.id.asc())
        .first()
    )


def update_user_calendar_id(user, calendar_id):
    user.calendar_id = calendar_id
    return user
