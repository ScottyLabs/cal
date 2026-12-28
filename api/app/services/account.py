"""Deleting an account, with everything that says who it was."""

from datetime import datetime, timezone

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.models.cancellation import forget_pictures, remember_canceled
from app.models.models import (
    Cancellation,
    DeletedAccount,
    Email,
    Event,
    EventHost,
    GoingDate,
    Organization,
    Update,
    User,
    UserSavedEvent,
)
from app.models.organization import find_own_host
from app.models.user import andrew_id_of, name_of
from app.services.updates import lines_move, tell_canceled
from app.utils.auth import ANDREW_DOMAIN, hash_of

# What is there in place of a name.
NOBODY = "Deleted account"


def delete_account(db: Session, user: User) -> None:
    """Whoever goes to an event that they hold alone hears that it is canceled, and whoever gets their spot hears of that. What the database ties to the user goes with it."""
    # Before the events, as when someone answers.
    db.get(User, user.id, with_for_update={"key_share": True})
    goes = or_(
        *(
            Event.id.in_(select(table.event_id).where(table.user_id == user.id))
            for table in (UserSavedEvent, GoingDate)
        )
    )
    with lines_move(db, goes, user):
        _delete(db, user)


def _delete(db: Session, user: User) -> None:
    host = find_own_host(db, user.id)
    if host:
        _end_events(db, user, host)
    _forget_what_they_sent(db, user, host)
    andrew_id = andrew_id_of(user)
    db.execute(delete(EventHost).where(EventHost.andrew_id == andrew_id))
    if user.oidc_sub:
        gone = DeletedAccount(who=hash_of(user.oidc_sub), at=datetime.now(timezone.utc))
        db.merge(gone)
    # Some have a second one, from someone who added them by their Andrew ID before they signed in.
    is_other = and_(
        User.oidc_sub.is_(None),
        func.lower(func.trim(User.email)) == f"{andrew_id}@{ANDREW_DOMAIN}",
    )
    db.execute(delete(User).where(or_(User.id == user.id, is_other)))


def _end_events(db: Session, user: User, host: Organization) -> None:
    events = select(Event.id).where(Event.org_id == host.id)
    canceled = remember_canceled(db, db.scalars(events))
    db.flush()
    db.execute(delete(Email).where(Email.event_id.in_(events)))
    # The database deletes everything about them.
    db.execute(delete(Organization).where(Organization.id == host.id))
    tell_canceled(db, canceled, user, None, at_once=True)
    db.flush()


def _forget_what_they_sent(db: Session, user: User, host: Organization | None) -> None:
    """Their name and address where others have them: canceled events with their posters, messages and emails."""
    if host:
        theirs = Cancellation.org_id == host.id
        nothing = {"host": NOBODY, "message": None, "picture": None}
        db.execute(update(Cancellation).where(theirs).values(nothing))
        forget_pictures(db)
        # Of an event that they held with a club, there is only the text.
        ending = f" and {name_of(user)}"
        db.execute(
            update(Cancellation)
            .where(Cancellation.host.endswith(ending, autoescape=True))
            .values(host=func.left(Cancellation.host, -len(ending)))
        )
    is_theirs = or_(
        Update.facts["quote"][2].astext == str(user.id),
        Update.facts["by_id"].astext == str(user.id),
    )
    for sent in db.scalars(select(Update).where(is_theirs)):
        if sent.kind in ("message", "problem"):
            db.delete(sent)
            continue
        facts = {name: sent.facts[name] for name in sent.facts if name != "quote"}
        if "by" in facts:
            facts["by"] = NOBODY
        sent.facts = {**facts, "quote": None}
    db.execute(delete(Email).where(Email.facts["by_id"].astext == str(user.id)))
    db.flush()
