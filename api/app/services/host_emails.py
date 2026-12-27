"""What people hear when another host asks them to hold an event together."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.emails.letter import Letter, Link
from app.emails.words import event_url, place_name, when
from app.models.event_page import find_date
from app.models.models import Admin, Email, Event, Organization, User
from app.services.email import is_on, queue, to_send
from app.utils.auth import ORG_ROLES


def asked_today(db: Session, event: Event) -> int:
    """How many hosts got an email about this event in the last 24 hours."""
    since = datetime.now(timezone.utc) - timedelta(days=1)
    asked = select(func.count(Email.facts["host"].astext.distinct())).where(
        Email.event_id == event.id, Email.kind == "host", Email.created_at > since
    )
    return db.scalar(asked) or 0


def tell_host_asked(db: Session, event: Event, host: Organization, by: User) -> None:
    """Everyone who can answer for it. Asked again, nobody hears of it twice."""
    shown = find_date(event, None)
    if not is_on() or not shown:
        return
    people = db.scalars(
        select(User.id)
        .join(Admin, Admin.user_id == User.id)
        .where(
            Admin.org_id == host.id,
            Admin.role.in_(ORG_ROLES),
            Admin.category_id.is_(None),
            User.oidc_sub.isnot(None),
            User.id != by.id,
        )
    ).all()
    is_person = host.type == "PERSON"
    title = f"{event.org.name} asked {'you' if is_person else host.name} to host {shown.title}"
    text = "If you accept, your name is on the event, and you can edit it and see who signed up."
    if not is_person:
        text = f"If you accept, the event is on the page of {host.name} too. Its people can edit it and see who signed up."
    letter = Letter(
        subject=title,
        preview=str(when(shown)),
        title=title,
        facts=[str(when(shown)), place_name(shown.location, None)],
        text=text,
        buttons=[Link("Review request", event_url(shown))],
        why="You get this because they asked you."
        if is_person
        else f"You get this because you manage {host.name}.",
    )
    queue(
        db,
        [
            to_send(
                letter,
                "host",
                f"host:{event.id}:{host.id}:{user_id}",
                user_id=user_id,
                event_id=event.id,
                facts={"host": host.id},
            )
            for user_id in people
        ],
    )
