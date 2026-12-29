"""What is left of a date that is canceled while people still want to go."""

from collections.abc import Collection, Iterable
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import delete, exists, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, contains_eager, selectinload

from app.models.event_page import host_to_dict
from app.models.going import day_of, load_answers
from app.models.hosts import host_names
from app.models.models import (
    Admin,
    CanceledPicture,
    Cancellation,
    Event,
    EventHost,
    EventOccurrence,
    EventPicture,
    Organization,
)
from app.models.picture import picture_path, poster_of
from app.utils.auth import ORG_ROLES, current_user, has_key


def cancel(
    db: Session, shown: EventOccurrence, user_ids: Iterable[int], message: str | None
) -> list[Cancellation]:
    """These people keep the date, as canceled. Call keep_pictures() once, before the events are deleted."""
    event = shown.event
    canceled = [
        Cancellation(
            user_id=user_id,
            event_id=event.id,
            follows_id=event.follows_id or event.id,
            org_id=event.org_id,
            host=host_names(event),
            title=shown.title,
            location=shown.location,
            start_datetime=shown.start_datetime,
            end_datetime=shown.end_datetime,
            is_all_day=shown.is_all_day,
            event_timezone=event.event_timezone,
            message=message,
            link_key=event.key,
            poster=poster_of(shown.title, event.title, event.poster),
            picture=event.picture,
        )
        for user_id in user_ids
    ]
    db.add_all(canceled)
    return canceled


def keep_pictures(db: Session, canceled: Iterable[Cancellation]) -> None:
    ids = {row.event_id for row in canceled if row.picture}
    if not ids:
        return
    uploaded = select(Event.picture, EventPicture.jpeg).join(
        EventPicture, EventPicture.event_id == Event.id
    )
    db.execute(
        insert(CanceledPicture)
        .from_select(["picture", "jpeg"], uploaded.where(Event.id.in_(ids)))
        .on_conflict_do_nothing()
    )


def forget_pictures(db: Session) -> None:
    """Those that no cancellation has any more."""
    is_kept = exists().where(Cancellation.picture == CanceledPicture.picture)
    db.execute(delete(CanceledPicture).where(~is_kept))


def remember_canceled(
    db: Session, event_ids: Iterable[int], message: str | None = None
) -> list[Cancellation]:
    """Call it before these are deleted, also with what they are in. Everyone who goes keeps the dates to come, as canceled."""
    ids = list(event_ids)
    now = datetime.now(timezone.utc)
    dates = db.scalars(
        select(EventOccurrence)
        .join(EventOccurrence.event)
        .options(
            contains_eager(EventOccurrence.event).options(
                selectinload(Event.org),
                selectinload(Event.second).joinedload(EventHost.org),
                selectinload(Event.recurrence_rules),
            )
        )
        .where(
            EventOccurrence.event_id.in_(ids),
            EventOccurrence.over_at > now,
            # People go to a class by their section.
            ~Event.is_class,
        )
        .order_by(EventOccurrence.start_datetime)
    )
    goers = load_answers(db, ids, with_hosts=True)
    canceled = []
    for shown in dates:
        event = shown.event
        day = day_of(shown.start_datetime, event.event_timezone)
        who = goers(event.id, day if event.recurrence_rules else None)
        canceled += cancel(db, shown, who, message)
    keep_pictures(db, canceled)
    return canceled


def canceled_sessions(
    db: Session, user_id: int, first: datetime, last: datetime
) -> list[dict[str, Any]]:
    """As the calendar has them. Nobody goes, so they take no time."""
    rows = db.execute(
        select(Cancellation, Organization.logo_url)
        .outerjoin(Organization, Organization.id == Cancellation.org_id)
        .where(
            Cancellation.user_id == user_id,
            Cancellation.start_datetime < last,
            Cancellation.end_datetime > first,
        )
        .order_by(Cancellation.start_datetime)
    )
    return [
        {
            "event_id": row.event_id,
            "day": day_of(row.start_datetime, row.event_timezone).isoformat(),
            "title": row.title,
            "start": row.start_datetime.isoformat(),
            "end": row.end_datetime.isoformat(),
            "all_day": row.is_all_day,
            "timezone": row.event_timezone,
            "location": row.location,
            "host_id": row.org_id,
            "host": row.host,
            "logo": logo,
            "poster": row.poster,
            "picture": picture_path(row.event_id, row.picture),
            "kind": "event",
            "repeats": None,
            "going": False,
            "every": False,
            "canceled": True,
        }
        for row, logo in rows
    ]


def find_canceled(
    db: Session,
    event_ids: Collection[int],
    day: date | None,
    key: str | None,
    is_gone: bool = False,
) -> dict[str, Any] | None:
    """What to say to someone with an old link to an event or another part of its series, with what its poster is drawn from: about this day, or without one about the first. When all of it `is_gone`, about the nearest day. One that was not listed needs its `key`, but not from those who wanted to go or held it. Only they get the message too."""
    user = current_user()
    user_id = user and user.id
    runs = exists().where(
        Admin.user_id == user_id,
        Admin.org_id == Cancellation.org_id,
        Admin.role.in_(ORG_ROLES),
    )
    is_theirs = or_(Cancellation.user_id == user_id, runs)
    is_one = Cancellation.event_id.in_(event_ids)
    is_of_series = or_(
        is_one,
        Cancellation.follows_id.in_(event_ids),
        Cancellation.follows_id.in_(select(Cancellation.follows_id).where(is_one)),
    )
    found_rows = db.execute(
        select(Cancellation, is_theirs, Organization)
        .outerjoin(Organization, Organization.id == Cancellation.org_id)
        .where(is_of_series)
        .distinct(Cancellation.start_datetime)
        .order_by(Cancellation.start_datetime, is_theirs.desc())
    )
    told = {
        row: (theirs, org)
        for row, theirs, org in found_rows
        if theirs or row.link_key is None or has_key(row.link_key, key)
    }
    rows = list(told)
    days = {day_of(row.start_datetime, row.event_timezone): row for row in rows}
    found = day or min(days, default=None)
    if day and is_gone:
        found = min(days, key=lambda one: abs(one - day), default=None)
    if not found or not (row := days.get(found)):
        return None
    theirs, org = told[row]
    return {
        "canceled": row.title,
        "host": row.host,
        # Its page, which has what else it holds.
        "org": host_to_dict(org) if org and org.type != "PERSON" else None,
        "day": found.isoformat(),
        "start": row.start_datetime.isoformat(),
        "end": row.end_datetime.isoformat(),
        "all_day": row.is_all_day,
        "timezone": row.event_timezone,
        "poster": row.poster,
        "picture": picture_path(row.event_id, row.picture),
        "is_listed": row.link_key is None,
        "message": row.message if theirs else None,
    }
