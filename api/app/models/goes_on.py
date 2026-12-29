"""When an event goes on as another one: a host changes all later dates of a series, a linked calendar does, or a better source lists it too."""

from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    ColumnElement,
    and_,
    delete,
    exists,
    func,
    inspect,
    literal,
    or_,
    select,
    true,
    update,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.going import day_of
from app.models.models import (
    Cancellation,
    CheckIn,
    Event,
    EventHost,
    EventOccurrence,
    EventPicture,
    GoingDate,
    Plan,
    Update,
    UserSavedEvent,
)

# What an import knows nothing of.
ONLY_HERE = {
    "guest_list",
    "spots",
    "signup_minutes",
    "signup_url",
    "questions",
    "is_listed",
    "poster",
}
# Someone set up something for it on this site. Spots and a last day need a guest list.
RUN_HERE = or_(
    Event.user_edited.isnot(None),
    Event.guest_list,
    Event.signup_url.isnot(None),
    ~Event.is_listed,
    Event.poster.isnot(None),
    Event.picture.isnot(None),
    exists().where(EventHost.event_id == Event.id).correlate(Event),
)


def copy_of(row, **changes):
    names = {c.key for c in inspect(type(row)).column_attrs} - {"id"}
    return type(row)(**{name: getattr(row, name) for name in names} | changes)


def go_on_as(
    db: Session, event: Event, later: Event, since: datetime, kept: set[datetime]
) -> None:
    """From this date on, the event is a series of its own, with the same sign-ups, poster, hosts and people. `kept`: the starts of the dates that stay. Call it while the event still has its first date."""
    # Before is_listed, which would make another one: a series has one link.
    later.link_key = event.link_key
    for name in ONLY_HERE | {"picture"}:
        setattr(later, name, getattr(event, name))
    if picture := db.get(EventPicture, event.id):
        db.add(copy_of(picture, event_id=later.id))
    if event.second:
        db.add(copy_of(event.second, event_id=later.id))
    # The first part can be over before anyone answers.
    requests = select(Update).where(Update.event_id == event.id, Update.kind == "host")
    for asked in db.scalars(requests).all():
        db.add(copy_of(asked, event_id=later.id, by_email=False))
    hand_over(db, event, later.id, since, kept)


def hand_over(
    db: Session,
    event: Event,
    to: int,
    since: datetime | None = None,
    kept: set[datetime] | None = None,
) -> None:
    """Gives all that people have with an event to the one with the id `to`: who goes and since when, what they answered, who was there, what was canceled, what they hear of it, and links. With `since` only that of the dates from then on, without those in `kept`. Who goes every time then goes to both."""
    zone, starts = event.event_timezone, kept or set()
    days = {day_of(start, zone) for start in starts}

    def is_later(start):
        return and_(start >= since, start.not_in(starts)) if since else true()

    moved: list[tuple[Any, Any]] = [
        (table, is_later(table.start_datetime)) for table in (Cancellation, Update)
    ]

    def of_day(table):
        if not since:
            return true()
        return and_(table.day >= day_of(since, zone), table.day.not_in(days))

    if since:
        moved.append((EventOccurrence, is_later(EventOccurrence.start_datetime)))
    else:
        moved.append((Plan, true()))
    for table, which in moved:
        db.execute(
            update(table).where(table.event_id == event.id, which).values(event_id=to)
        )
    for table, columns, which in (
        (UserSavedEvent, ["saved_at", "answers"], true()),
        (
            GoingDate,
            ["day", "going", "answered_at", "answers"],
            of_day(GoingDate),
        ),
        (CheckIn, ["day", "at", "by_id"], of_day(CheckIn)),
    ):
        theirs = and_(table.event_id == event.id, which)
        own = [getattr(table, name) for name in ("user_id", *columns)]
        db.execute(
            insert(table)
            .from_select(
                ["user_id", *columns, "event_id"],
                select(*own, literal(to, BigInteger)).where(theirs),
            )
            .on_conflict_do_nothing()
        )
        if table is not UserSavedEvent or not since:
            db.execute(
                delete(table).where(theirs),
                execution_options={"synchronize_session": False},
            )
    first = event.follows_id or event.id
    db.execute(
        update(Event)
        .where(Event.id == to)
        .values(follows_id=func.coalesce(Event.follows_id, first))
    )


def family(db: Session, event: Event) -> list[Event]:
    """The event, and all series that go on with it."""
    later = select(Event).where(
        Event.follows_id == (event.follows_id or event.id),
        Event.start_datetime > event.start_datetime,
    )
    return [event, *db.scalars(later.order_by(Event.start_datetime))]


def in_series_of(event: Event) -> ColumnElement[bool]:
    """Whether another is a part of the same series, before it or after."""
    first = event.follows_id or event.id
    return or_(Event.id == first, Event.follows_id == first)


def whole_series(db: Session, event: Event) -> list[Event]:
    return list(db.scalars(select(Event).where(in_series_of(event))))


def split_here(db: Session, event: Event) -> list[Event]:
    """The series that hosts here made of later dates of an imported one. No import finds them."""
    found, is_its = [], False
    for part in sorted(whole_series(db, event), key=lambda part: part.start_datetime):
        if part.ical_uid or part.agent_run_id:
            is_its = part.id == event.id
        elif is_its:
            found.append(part)
    return found


def find_next(db: Session, event_id: int) -> int | None:
    """The id of what goes on with an event that is gone."""
    later = select(Event.id).where(Event.follows_id == event_id)
    return db.scalar(later.order_by(Event.start_datetime).limit(1))
