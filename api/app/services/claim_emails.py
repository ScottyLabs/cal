"""What people hear about requests to manage a club or a course."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.emails.letter import Letter, Link
from app.emails.words import host_url, manage_url
from app.models.models import Admin, Claim, Organization, User
from app.models.user import name_of
from app.services.email import is_on, queue, to_send


def tell_asked(db: Session, claim: Claim, user: User) -> None:
    """The admins of the host. Without any nobody gets an email, and site admins see the request in the app."""
    if not is_on() or not claim.org_id:
        return
    host = db.get_one(Organization, claim.org_id)
    asked = f"{name_of(user)} asked to manage {host.name}"
    admins = db.scalars(
        select(User.id)
        .join(Admin, Admin.user_id == User.id)
        .where(
            Admin.org_id == claim.org_id,
            Admin.role == "admin",
            Admin.category_id.is_(None),
            User.oidc_sub.isnot(None),
            User.id != user.id,
        )
    ).all()
    letter = Letter(
        subject=asked,
        preview=claim.note,
        title=asked,
        quote=(claim.note, f"{name_of(user)}, {user.email}"),
        buttons=[Link("Review request", manage_url(host))],
        why=f"You get this because you manage {host.name}.",
    )
    queue(
        db,
        [
            to_send(letter, "claim", f"claim:{claim.id}:asked:{id_}", user_id=id_)
            for id_ in admins
        ],
    )


def tell_decided(db: Session, claim: Claim, by: User) -> None:
    if not is_on() or claim.user_id == by.id:
        return
    host = db.get_one(Organization, claim.org_id) if claim.org_id else None
    name = host.name if host else claim.name
    if claim.status == "approved" and host:
        title = f"You can now manage {name}"
        text = "Add events, link a calendar, or add other people."
        buttons = [Link("View page", host_url(host))]
    else:
        title = f"Your request to {'manage' if host else 'add'} {name} was declined"
        text = "If you think that is a mistake, reply to this email."
        buttons = []
    letter = Letter(
        subject=title,
        preview=text,
        title=title,
        text=text,
        buttons=buttons,
        why=f"You get this because you asked to {'manage' if host else 'add'} {name}.",
    )
    key = f"claim:{claim.id}:{claim.status}"
    queue(db, [to_send(letter, "claim", key, user_id=claim.user_id)])
