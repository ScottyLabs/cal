"""The weekly email, on Sunday evening: the week of a person, what is new from their clubs, and a few events that fit."""

import logging
from collections.abc import Iterable
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, contains_eager

from app.emails.letter import Letter, Link, Picture, Poster, Row
from app.emails.week import draw_week, inks
from app.emails.words import event_url, place_name, poster_url, short_day, web_url, when
from app.models.hosts import held_by, host_names
from app.models.models import (
    CalendarSource,
    Email,
    Event,
    EventHost,
    EventOccurrence,
    User,
)
from app.models.suggestions import (
    OpenDate,
    Person,
    Suggestion,
    is_for_guests,
    load_person,
    open_dates,
    suggest,
)
from app.services.email import is_on, kinds, queue, to_send, unsubscribe_url
from app.services.evening_emails import EVENING
from app.utils.date import DEFAULT_TZ

log = logging.getLogger(__name__)

SUNDAY = 6
WEEK = timedelta(weeks=1)
MOST_NEW = 5
# So long nobody is told of the same event again.
SILENCE = timedelta(weeks=8)

# The last week that everyone was told about. Another worker, or this one after a restart, finds the keys of the emails.
_told: date | None = None


def tell_about_the_week(db: Session, now: datetime | None = None) -> None:
    global _told
    now = now or datetime.now(timezone.utc)
    here = now.astimezone(DEFAULT_TZ)
    monday = here.date() + timedelta(days=1)
    is_time = here.weekday() == SUNDAY and here.hour in EVENING
    if not is_on() or "week" not in kinds() or not is_time or _told == monday:
        return

    def key(user_id: int) -> str:
        return f"week:{user_id}:{monday}"

    wanted = db.scalars(
        select(User.id).where(User.email_week, User.oidc_sub.isnot(None))
    ).all()
    keys = [key(user_id) for user_id in wanted]
    done = set(db.scalars(select(Email.key).where(Email.key.in_(keys))))
    first = datetime.combine(monday, time(), DEFAULT_TZ)
    dates = open_dates(db, first, first + WEEK)
    for user_id in wanted:
        if key(user_id) in done:
            continue
        # One that fails does not keep the others from theirs.
        try:
            person = load_person(db, db.get_one(User, user_id))
            if found := _write(db, person, monday, dates, now):
                letter, facts = found
                email = to_send(
                    letter, "week", key(user_id), user_id=user_id, facts=facts
                )
                queue(db, [email])
            db.commit()
        except Exception:
            db.rollback()
            log.exception("There is no weekly email for user %s", user_id)
    _told = monday


def _write(
    db: Session,
    person: Person,
    monday: date,
    dates: Iterable[OpenDate],
    now: datetime,
) -> tuple[Letter, dict] | None:
    """And what it suggests, so that it does not say so again. None for a week with nothing in it."""
    hosts = (
        [link.org for link in person.schedule.schedule_orgs] if person.schedule else []
    )
    # Courses come first, as in the app.
    hosts.sort(key=lambda host: host.type != "COURSE")
    in_week = [
        shown
        for shown in person.dates
        if shown.end_datetime > now and shown.start_datetime < now + timedelta(days=9)
    ]
    week = draw_week(monday, in_week, inks(host.id for host in hosts))
    if not week:
        return None

    new = _new_dates(db, person, {h.id for h in hosts if h.type != "COURSE"}, now)
    told = _told_lately(db, person.user.id, now) | {
        (shown.org_id, shown.title) for shown in new
    }
    found = sorted(
        suggest(db, person, dates, seen=told), key=lambda one: one.date.start_datetime
    )
    sunday = monday + timedelta(days=6)
    until = (
        f"{sunday.day}" if sunday.month == monday.month else f"{sunday:%b} {sunday.day}"
    )
    day, [first, *_] = week.text[0]
    letter = Letter(
        subject=f"Your week, {monday:%B} {monday.day} - {until}",
        preview=f"{day.split(',')[0]}, {first}",
        about="Your week",
        large=f"{monday:%b} {monday.day} - {until}",
        week=week,
        rows_title="New from your clubs",
        rows=[_row(shown) for shown in new],
        posters_title="Events when you're free",
        posters=[_poster(one) for one in found],
        buttons=[Link("Open your calendar", web_url("/", day=monday.isoformat()))],
        why="You get this because you turned on the weekly email.",
        unsubscribe=unsubscribe_url(person.user.id, "week"),
    )
    return letter, {"suggested": [[one.date.org_id, one.date.title] for one in found]}


def _told_lately(db: Session, user_id: int, now: datetime) -> set[tuple[int, str]]:
    earlier = select(Email.facts).where(
        Email.user_id == user_id,
        Email.kind == "week",
        Email.created_at > now - SILENCE,
    )
    return {
        (org_id, title)
        for facts in db.scalars(earlier)
        for org_id, title in facts.get("suggested", [])
    }


def _new_dates(
    db: Session, person: Person, host_ids: set[int], now: datetime
) -> list[EventOccurrence]:
    """The next date of each event that these hosts added since last Sunday, and that the person has not answered."""
    dates = db.scalars(
        select(EventOccurrence)
        .join(EventOccurrence.event)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .where(
            held_by(host_ids),
            Event.created_at > now - WEEK,
            Event.is_listed,
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            EventOccurrence.start_datetime > now,
        )
        .options(
            contains_eager(EventOccurrence.event)
            .selectinload(Event.second)
            .joinedload(EventHost.org)
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    )
    answered = person.going.series | {event_id for event_id, _ in person.going.dates}
    # A meeting is often posted date by date.
    found: dict[tuple[int, str], EventOccurrence] = {}
    for shown in dates:
        if shown.event_id not in answered and is_for_guests(shown.title):
            found.setdefault((shown.org_id, shown.title), shown)
    return list(found.values())[:MOST_NEW]


def _row(shown: EventOccurrence) -> Row:
    time_ = when(shown)
    return Row(
        short_day(time_.start),
        Link(shown.title, event_url(shown)),
        f"{time_.hours}, {place_name(shown.location, None)}, {host_names(shown.event)}",
    )


def _poster(one: Suggestion) -> Poster:
    shown, time_ = one.date, when(one.date)
    place = place_name(shown.location, None)
    alt = f"{shown.title}, {short_day(time_.start)}, {time_.hours}, {place}"
    return Poster(Picture(poster_url(shown), alt), event_url(shown), one.reason)
