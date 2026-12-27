"""The evening before: what someone goes to tomorrow, and for hosts how many people come."""

from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.emails.letter import Letter, Link, Row
from app.emails.words import (
    clock,
    event_url,
    load_buildings,
    long_day,
    place_name,
    when,
)
from app.models.going import day_of, load_going, who_goes
from app.models.models import Admin, CalendarSource, Event, EventOccurrence, User
from app.models.schedule_sections import SOC_SOURCE_URL
from app.services.email import is_on, queue, to_send, unsubscribe_url
from app.services.event_emails import draw
from app.utils.auth import ORG_ROLES

# From 6 PM where the event is. If the server is down then, it can be a few hours later.
EVENING = range(18, 22)

# The last day that each timezone was told about, so that this is worked out once and not twice a minute. Another worker, or this one after a restart, finds the keys of the emails.
_told: dict[str, date] = {}


def tell_about_tomorrow(db: Session, now: datetime | None = None) -> None:
    if not is_on():
        return
    now = now or datetime.now(timezone.utc)
    soon = (
        EventOccurrence.start_datetime > now,
        EventOccurrence.start_datetime < now + timedelta(days=2),
    )
    zones = db.scalars(
        select(Event.event_timezone)
        .join(EventOccurrence, EventOccurrence.event_id == Event.id)
        .where(*soon)
        .distinct()
    )
    for zone in zones.all():
        here = now.astimezone(ZoneInfo(zone))
        day = here.date() + timedelta(days=1)
        if here.hour not in EVENING or _told.get(zone) == day:
            continue
        dates = db.scalars(
            select(EventOccurrence)
            .join(EventOccurrence.event)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .where(
                *soon,
                Event.event_timezone == zone,
                Event.source_url.is_distinct_from(SOC_SOURCE_URL),
                or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            )
            .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        )
        tomorrow = [
            date_ for date_ in dates if day_of(date_.start_datetime, zone) == day
        ]
        queue(db, _reminders(db, tomorrow, day, zone))
        queue(db, _counts(db, tomorrow, day))
        db.commit()
        _told[zone] = day


def _reminders(
    db: Session, tomorrow: list[EventOccurrence], day: date, zone: str
) -> Iterable[dict]:
    buildings = load_buildings(db)
    for user_id in db.scalars(select(User.id).where(User.email_reminders)).all():
        # Nobody needs to be told of their classes.
        going = load_going(db, user_id, set())
        theirs = [date_ for date_ in tomorrow if going.on(date_.event_id, day)]
        if not theirs:
            continue
        first = theirs[0]
        time = when(first)
        others = len(theirs) - 1
        at = "" if time.all_day else f", {clock(time.start)}"
        letter = Letter(
            subject=f"Tomorrow{at}: {first.title}"
            + (f" and {others} more" if others else ""),
            preview=place_name(first.location, None),
            why="You get this because you turned on reminders.",
            unsubscribe=unsubscribe_url(user_id, "reminder"),
        )
        if others:
            letter.large = "Tomorrow"
            letter.facts = [long_day(time.start)]
            letter.rows = [
                Row(
                    when(date_).hours,
                    Link(date_.title, event_url(date_)),
                    f"{place_name(date_.location, None)}, {date_.event.org.name}",
                )
                for date_ in theirs
            ]
        else:
            letter.title = "Tomorrow"
            letter.buttons = [Link("View event page", event_url(first))]
            draw(letter, first, buildings)
        key = f"reminder:{user_id}:{day}:{zone}"
        yield to_send(letter, "reminder", key, user_id=user_id)


def _counts(db: Session, tomorrow: list[EventOccurrence], day: date) -> Iterable[dict]:
    for date_ in tomorrow:
        event = date_.event
        in_line = who_goes(db, event, day) if event.guest_list else []
        if not in_line:
            continue
        number = len(in_line[: event.spots])
        waiting = len(in_line) - number
        facts = ["person signed up" if number == 1 else "people signed up"]
        if event.spots:
            facts = [f"of {event.spots} spot{'s' if event.spots > 1 else ''} taken"]
        if waiting:
            facts.append(f"{waiting} on the waitlist")
        for user_id in _hosts(db, event):
            letter = Letter(
                subject=f"{number} signed up for tomorrow: {date_.title}",
                preview=str(when(date_)),
                about=f"{date_.title}, tomorrow, {when(date_).hours}",
                large=str(number),
                facts=facts,
                buttons=[Link("See who's coming", event_url(date_))],
                why="You get this because you host this event.",
                unsubscribe=unsubscribe_url(user_id, "count"),
            )
            key = f"count:{event.id}:{day}:{user_id}"
            yield to_send(letter, "count", key, user_id=user_id, event_id=event.id)


def _hosts(db: Session, event: Event) -> list[int]:
    """Whoever wrote the event. If none of them runs the host any more, everyone who does."""
    runs = db.execute(
        select(User.id, User.email_counts)
        .join(Admin, Admin.user_id == User.id)
        .where(
            Admin.org_id == event.org_id,
            Admin.role.in_(ORG_ROLES),
            or_(Admin.category_id.is_(None), Admin.category_id == event.category_id),
            User.oidc_sub.isnot(None),
        )
        .order_by(User.id)
    ).all()
    wrote = [row for row in runs if row.id in (event.user_edited or [])]
    return [row.id for row in wrote or runs if row.email_counts]
