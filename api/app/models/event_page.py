"""What the page of an event says to anyone who opens it."""

from datetime import date, datetime, timezone

from sqlalchemy import func, or_, select, true
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from app.models.check_in import attendance, load_here, opens_at
from app.models.dates import dates_of
from app.models.goes_on import in_series_of
from app.models.going import (
    count_newcomers,
    day_of,
    how_days_repeat,
    said_by,
    same_title,
    stands_alone,
    who_goes,
)
from app.models.hosts import hosts_of
from app.models.models import (
    Event,
    EventHost,
    EventOccurrence,
    Organization,
    Update,
    User,
)
from app.models.picture import picture_path, poster_of
from app.models.questions import load_said
from app.models.recurrence_rule import how_it_repeats

# Fewer people than this could be picked out.
MIN_COUNT = 3

KINDS = {"COURSE": "course", "CLUB": "club", "PERSON": "person"}


def public_source(event: Event) -> str | None:
    """Where it comes from. The link of a calendar is only for the people who run it."""
    return None if event.calendar_source_id else event.source_url


def host_to_dict(host: Organization) -> dict:
    return {
        "id": host.id,
        "name": host.name,
        "logo": host.logo_url,
        "kind": KINDS.get(host.type, "group"),
        "course_number": host.name.split(" ")[0] if host.type == "COURSE" else None,
    }


def second_to_dict(second: EventHost) -> dict:
    """Also one that has not agreed. Of a person who is only asked, nothing is known but what the first host typed."""
    if second.org:
        return {**host_to_dict(second.org), "andrew_id": second.andrew_id}
    return {
        "id": None,
        "name": second.andrew_id,
        "logo": None,
        "kind": "person",
        "course_number": None,
        "andrew_id": second.andrew_id,
    }


def find_date(event: Event, day: date | None) -> EventOccurrence | None:
    """The one on this day, or without a day the next one, or the last if all are over. An event with one date can have moved since someone shared its day."""
    dates = sorted(event.event_occurrences, key=lambda o: (o.start_datetime, o.id))
    if day and event.recurrence_rules:
        return next(
            (o for o in dates if day_of(o.start_datetime, event.event_timezone) == day),
            None,
        )
    now = datetime.now(timezone.utc)
    return next((o for o in dates if o.over_at > now), dates[-1] if dates else None)


def all_dates(db: Session, event: Event) -> list[EventOccurrence]:
    """Those of the event, of the series before and after it that it is a part of, and of the others for a meeting that is posted date by date. The event then has its own."""
    is_one = in_series_of(event)
    if not stands_alone(event):
        is_one = or_(is_one, Event.id.in_(same_title(event)))
    dates = dates_of(db, is_one)
    own = [date_ for date_ in dates if date_.event_id == event.id]
    set_committed_value(event, "event_occurrences", own)
    return dates


def _date_to_dict(occurrence: EventOccurrence, is_told: bool) -> dict:
    """`is_told`: whether a message of the host is for them too."""
    return {
        "event_id": occurrence.event_id,
        "key": occurrence.event.key,
        "day": day_of(
            occurrence.start_datetime, occurrence.event.event_timezone
        ).isoformat(),
        "start": occurrence.start_datetime.isoformat(),
        "end": occurrence.end_datetime.isoformat(),
        "location": occurrence.location,
        "place_in_text": occurrence.event.place_in_text,
        "moved_from": occurrence.moved_from and occurrence.moved_from.isoformat(),
        "moved_message": occurrence.moved_message if is_told else None,
    }


def _past_dates(db: Session, dates: list[EventOccurrence], now: datetime) -> list[dict]:
    """Those that are over, the latest first, each with how many were there."""
    over = [o for o in reversed(dates) if o.over_at <= now]
    counts = attendance(db, over) if over else {}
    return [
        {
            "event_id": o.event_id,
            "key": o.event.key,
            "day": day.isoformat(),
            "start": o.start_datetime.isoformat(),
            **counts[o.event_id, day],
        }
        for o in over
        for day in [day_of(o.start_datetime, o.event.event_timezone)]
    ]


def _load_messages(
    db: Session, shown: EventOccurrence, reader: User | None
) -> list[dict]:
    """What the host wrote to the guests of this date, first to last: to this one, or without a `reader` to any of them."""
    quote = Update.facts["quote"]
    sent = (
        select(quote)
        .where(
            Update.event_id == shown.event_id,
            Update.kind == "message",
            Update.start_datetime == shown.start_datetime,
            true() if reader is None else Update.user_id == reader.id,
        )
        .group_by(quote)
        .order_by(func.min(Update.id))
    )
    return [{"text": text, "by": by} for text, by, *_ in db.scalars(sent)]


def event_page(
    db: Session,
    event: Event,
    dates: list[EventOccurrence],
    shown: EventOccurrence,
    user: User | None,
    can_edit: bool,
    runs: bool,
) -> dict:
    """`dates`: from all_dates. `shown`: the one it is about, from find_date. `runs`: whether they are one of those who hold it, and not only a site admin."""
    now = datetime.now(timezone.utc)
    day = day_of(shown.start_datetime, event.event_timezone)
    rule = event.recurrence_rules[0] if event.recurrence_rules else None
    repeats = (
        how_it_repeats(rule)
        if rule
        else how_days_repeat(
            {day_of(o.start_datetime, o.event.event_timezone) for o in dates}
        )
    )

    in_line = who_goes(db, event, day)
    people = in_line[: event.spots]
    hosts = hosts_of(event)
    newcomers = count_newcomers(
        db, set(people), [host.id for host in hosts], shown.start_datetime
    )
    closes = event.closes_for(shown.start_datetime)

    def count(number: int) -> int | None:
        return number if runs or number >= MIN_COUNT else None

    you, is_told, messages = None, runs, []
    if user:
        going, limited = said_by(db, user.id, set(), event.id)
        if limited and user.id in in_line[event.spots :]:
            going.wait({(event.id, day if rule else None)})
        is_told = runs or bool(going.event_ids or going.waiting)
        each = going.by_title if repeats and not rule else going.series
        said = load_said(db, event, day, user.id) if event.questions else {}
        here = None
        if event.guest_list and is_told:
            messages = _load_messages(db, shown, None if runs else user)
        if event.guest_list and opens_at(shown) <= now:
            here = load_here(db, shown).get(user.id)
        you = {
            "going": going.on(event.id, day),
            "every": event.id in each,
            "hosting": runs,
            # When they were checked in.
            "here": here and here.isoformat(),
            "waiting": in_line.index(user.id) + 1 - len(people)
            if going.waits(event.id, day) and user.id in in_line
            else None,
            "answers": said.get(user.id),
        }

    return {
        "id": event.id,
        "key": event.key,
        "title": shown.title,
        "description": shown.description,
        "audience": event.audience,
        "topics": event.topics or [],
        "host": host_to_dict(hosts[0]),
        "cohost": host_to_dict(hosts[1]) if len(hosts) > 1 else None,
        "source_url": public_source(event),
        "also_at": event.also_at,
        "has_meeting": event.meeting_url is not None,
        "meeting_url": event.meeting_url if is_told else None,
        "is_linked": event.calendar_source_id is not None,
        "all_day": event.is_all_day,
        "timezone": event.event_timezone,
        "repeats": repeats,
        "date": _date_to_dict(shown, is_told),
        "messages": messages,
        "next_dates": [_date_to_dict(o, is_told) for o in dates if o.over_at > now],
        "past_dates": _past_dates(db, dates, now) if runs else [],
        "guest_list": event.guest_list,
        "spots": event.spots,
        # Said even when it is one person, because people need to know what is left.
        "taken": len(people) if event.spots else None,
        "waiting": len(in_line) - len(people),
        "signup_closes": closes and closes.isoformat(),
        "signup_url": event.signup_link,
        "questions": event.questions or [],
        "is_listed": event.is_listed,
        "poster": poster_of(shown.title, event.title, event.poster),
        "picture": picture_path(event.id, event.picture),
        "going": count(len(people)),
        "first_time": count(newcomers) if event.is_listed else None,
        "you": you,
        "can_edit": can_edit,
    }
