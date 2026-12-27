"""A few coming events for one person. Each fits their free time, and has a place and one true reason. Setup ends with them, and the weekly email has them too."""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, contains_eager

from app.models.event_page import MIN_COUNT, signup_end
from app.models.going import (
    EVERY_TIME,
    Going,
    day_of,
    going_occurrences,
    load_answers,
    load_going,
    repeats_by_title,
    schedule_going,
)
from app.models.hosts import hosts_of, one_is, with_second
from app.models.models import (
    CalendarSource,
    Event,
    EventHost,
    EventOccurrence,
    Organization,
    Schedule,
    User,
)
from app.models.schedule import find_schedule
from app.models.schedule_sections import CLASS_SOURCES, IS_CLASS, SOC_SOURCE_URL
from app.utils.auth import listed_for
from app.utils.date import DEFAULT_TZ

MOST = 3
TWO_WEEKS = timedelta(days=14)
# What says no end is on for at least so long.
SHORTEST = timedelta(hours=1)
LONGEST = timedelta(hours=8)
# Longer titles do not fit on a poster.
LONGEST_TITLE = 70

NO_PLACE = re.compile(
    r"^\W*$|^(see|private location|virtual|online|remote|zoom|n/?a|none|unknown)\b|\btb[ad]\b|to be (determined|announced)|https?://",
    re.IGNORECASE,
)
# On calendars because someone has to do something by then, or because a room is taken.
NOT_FOR_GUESTS = re.compile(
    r"\b(registration|register|roster|fees?|dues|deadline|due|applications?|auditions?|mandatory|required|hold|elections?|officers?|e-?board|canceled|cancelled)\b",
    re.IGNORECASE,
)
COSTS = re.compile(
    r"\$ ?\d|universitytickets|ticketmaster|\b(buy|purchase) tickets?\b", re.IGNORECASE
)
# People come to these for the club, not for the evening.
FOR_THE_CLUB = re.compile(r"\b(practice|rehearsal|training)\b", re.IGNORECASE)
MEETING = re.compile(r"\bmeeting\b", re.IGNORECASE)
UNDERGRADUATE_HOST = re.compile(r"\b(First[ -]Year|Undergraduate)\b")
GRADUATE_HOST = re.compile(r"\b(Tepper|Masters?|MBA|MSBA|MS|Graduate)\b")
# Where someone looks for a club, such as a fair.
OF_MANY_CLUBS = re.compile(r"\bstudent organizations\b", re.IGNORECASE)
# What the tags of a club, the topics of an event and the department of a course have in common. Left out is what says little, such as "Social".
INTERESTS = {
    "Games": {"Gaming"},
    "Dance": {"Dance", "Dance-focused"},
    "Music": {"Music", "Music-focused", "57"},
    "Theater": {"Performance", "Performance/Artistic", "54"},
    "Art": {"Art", "Maker Activities", "60"},
    "Sports": {
        "Sports",
        "Sports and Recreation",
        "Club Sports/Recreation",
        "Martial Arts",
    },
    "Technology": {"Technology", "Engineering", "Hackathon"},
    "Sustainability": {"Sustainability"},
    "Community service": {"Community Engagement", "Civic Engagement", "Philanthropy"},
    "Careers": {"Career Recruiting", "Networking", "Professional"},
}
# Only for people who follow the host: nobody wants to be told of these because of something else.
PRIVATE_MATTERS = {
    "Religious/Spiritual",
    "Religious and Spiritual",
    "Political/Advocacy",
}


def interests(host: Organization, topics: Iterable[str] = ()) -> list[str]:
    """What a host is about. A club says it better than its events, which have all kinds of topics."""
    if host.type == "COURSE":
        words = {host.name[:2]}
    elif host.type == "CLUB":
        words = set(host.tags or [])
    else:
        words = set(topics)
    return [name for name, of in INTERESTS.items() if not of.isdisjoint(words)]


@dataclass
class Person:
    """What is known of them: what they follow and what they go to."""

    user: User
    schedule: Schedule | None
    going: Going
    # All that they go to, over or to come.
    dates: list[EventOccurrence]


def load_person(db: Session, user: User) -> Person:
    schedule = find_schedule(db, user)
    going = schedule_going(db, schedule) if schedule else load_going(db, user.id, set())
    return Person(user, schedule, going, going_occurrences(db, going, with_hosts=True))


@dataclass
class OpenDate:
    date: EventOccurrence
    # How many people said yes.
    count: int


@dataclass
class Suggestion:
    date: EventOccurrence
    reason: str


def is_for_guests(title: str) -> bool:
    return not NOT_FOR_GUESTS.search(title)


def is_for_everyone(audience: str | None) -> bool:
    """Not only for members."""
    return audience == "Open to everyone." or "No membership" in (audience or "")


def _has_place(event: Event, date: EventOccurrence) -> bool:
    places = date.location, event.place_in_text or ""
    return any(not NO_PLACE.search(place.strip()) for place in places)


def _is_open(date: EventOccurrence, now: datetime) -> bool:
    """Whether a guest could just come."""
    event, length = date.event, date.end_datetime - date.start_datetime
    closes = signup_end(event, date.start_datetime)
    about = f"{date.title}\n{date.description or ''}"
    return (
        length <= LONGEST
        and len(date.title) <= LONGEST_TITLE
        and _has_place(event, date)
        and is_for_guests(date.title)
        and not COSTS.search(about)
        and not (event.audience or "").startswith("Members only.")
        and not (closes and closes <= now)
    )


def open_dates(db: Session, first: datetime, last: datetime) -> list[OpenDate]:
    """What starts from `first` up to `last` and could be for someone."""
    now = datetime.now(timezone.utc)
    dates = with_second(
        select(EventOccurrence)
        .join(EventOccurrence.event)
        .join(Event.org)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
    )
    found = db.scalars(
        dates.where(
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            listed_for(),
            ~IS_CLASS,
            one_is("CLUB", "GROUP", "COURSE"),
            ~EventOccurrence.is_all_day,
            EventOccurrence.start_datetime >= max(first, now),
            EventOccurrence.start_datetime < last,
        )
        .options(
            contains_eager(EventOccurrence.event).contains_eager(Event.org),
            contains_eager(EventOccurrence.event).selectinload(Event.recurrence_rules),
            contains_eager(EventOccurrence.event)
            .selectinload(Event.second)
            .joinedload(EventHost.org),
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    )
    dates = [date for date in found if _is_open(date, now)]
    in_line = load_answers(db, {date.event_id for date in dates})
    counted = [
        OpenDate(
            date,
            len(in_line(date.event_id, _day(date) if _repeats(date) else None)),
        )
        for date in dates
    ]
    return [
        open_
        for open_ in counted
        if not open_.date.event.spots or open_.count < open_.date.event.spots
    ]


def _repeats(date: EventOccurrence) -> bool:
    return bool(date.event.recurrence_rules)


def _day(date: EventOccurrence):
    return day_of(date.start_datetime, date.event.event_timezone)


def _host_ids(event: Event) -> set[int]:
    return {host.id for host in hosts_of(event)}


def _hours(date: EventOccurrence) -> tuple[datetime, datetime]:
    start = date.start_datetime
    return start, max(date.end_datetime, start + SHORTEST)


def _overlap(one: EventOccurrence, other: EventOccurrence) -> bool:
    (start, end), (from_, to) = _hours(one), _hours(other)
    return start < to and from_ < end


class _Ties:
    """What an event can have in common with someone."""

    def __init__(self, db: Session, person: Person) -> None:
        now = datetime.now(timezone.utc)
        hosts = (
            [link.org for link in person.schedule.schedule_orgs]
            if person.schedule
            else []
        )
        # {org id: number}
        self.courses = {
            org.id: org.name.split(" ")[0] for org in hosts if org.type == "COURSE"
        }
        self.follows = {org.id for org in hosts if org.type != "COURSE"}

        since = dict(
            db.execute(
                select(EVERY_TIME.c.event_id, EVERY_TIME.c.since).where(
                    EVERY_TIME.c.user_id == person.user.id
                )
            )
            .tuples()
            .all()
        )
        chosen = [
            (date, host)
            for date in person.dates
            if date.event.source_url not in CLASS_SOURCES
            for host in hosts_of(date.event)
            if host.type in ("CLUB", "GROUP")
        ]
        # Whoever starts to go every week was not there in the weeks before.
        self.been = {
            host.id
            for date, host in chosen
            if date.end_datetime < now
            and date.end_datetime > since.get(date.event_id, date.start_datetime)
        }

        # They have something from these already.
        self.coming = {host.id for date, host in chosen if date.end_datetime >= now}

        # {interest: what it is known from}
        self.likes: dict[str, str] = {}
        for host in [*hosts, *(host for _, host in chosen)]:
            name = self.courses.get(host.id, host.name)
            for interest in interests(host):
                self.likes.setdefault(interest, name)

        levels = [int(number[3:]) for number in self.courses.values()]
        graduate = sum(level >= 600 for level in levels)
        # Without courses nobody knows.
        self.is_graduate = graduate * 2 > len(levels) if levels else None

    def may_come(self, event: Event) -> bool:
        audience = (event.audience or "").lower()
        if re.match(r"(for|open to|the audience)\b", audience):
            if re.search(r"\bundergraduate", audience):
                return self.is_graduate is False
            if re.search(r"\bgraduate", audience):
                return self.is_graduate is True
            return True
        # Two hosts that are not both for the same people are for everyone.
        hosts = hosts_of(event)
        if all(
            "Grad-focused" in (host.tags or []) or GRADUATE_HOST.search(host.name)
            for host in hosts
        ):
            return self.is_graduate is True
        return not (
            self.is_graduate
            and all(UNDERGRADUATE_HOST.search(host.name) for host in hosts)
        )

    def reasons(self, open_: OpenDate) -> list[tuple[float, str]]:
        """What speaks for it, and how much. All of them are true, and the first one is said."""
        event = open_.date.event
        found = []
        for host in hosts_of(event):
            if number := self.courses.get(host.id):
                return [(6, f"From your {number} course staff")]
        hosts = [host for host in hosts_of(event) if host.type != "COURSE"]
        if not hosts:
            return []
        if been := next((host for host in hosts if host.id in self.been), None):
            found.append((5, f"You've been to {been.name} before"))
        if followed := next((host for host in hosts if host.id in self.follows), None):
            found.append((4, f"You follow {followed.name}"))

        topics = event.topics or []
        tags = [tag for host in hosts for tag in host.tags or []]
        is_private = not PRIVATE_MATTERS.isdisjoint([*topics, *tags])
        if not found and (is_private or FOR_THE_CLUB.search(event.title)):
            return []
        about = [name for host in hosts for name in interests(host, topics)]
        shared = next((name for name in about if name in self.likes), None)
        if shared:
            found.append((3, f"{shared}, like {self.likes[shared]}"))
        if open_.count >= MIN_COUNT:
            found.append(
                (min(3, 1.5 + open_.count / 20), f"{open_.count} people are going")
            )
        is_of_campus = any(host.type == "GROUP" for host in hosts)
        if is_of_campus and OF_MANY_CLUBS.search(event.description or ""):
            found.append((3, "Meet many clubs at once"))
        if "Free Food" in topics:
            found.append((1.5, "Free food"))
        if is_for_everyone(event.audience):
            # "Open to everyone", "Open to all students" or "Open to graduate students".
            found.append((1, (event.audience or "").split(".")[0]))
        return sorted(found, key=lambda reason: -reason[0])

    def is_new_to(self, event: Event) -> bool:
        return _host_ids(event).isdisjoint(self.been | self.follows)


def suggest(
    db: Session,
    person: Person,
    dates: Iterable[OpenDate],
    most: int = MOST,
    seen: Iterable[tuple[int, str]] = (),
) -> list[Suggestion]:
    """The best of `dates`, from open_dates, the best first: at most one of each host, and never two at the same time. `seen`: (org id, title) of what they were told of lately."""
    ties = _Ties(db, person)
    seen = set(seen)
    busy = [
        date
        for date in person.dates
        if not date.is_all_day
        and date.end_datetime - date.start_datetime < timedelta(days=1)
    ]
    said = {event_id for event_id, _ in person.going.dates}

    rated = []
    for open_ in dates:
        date, event = open_.date, open_.date.event
        if (
            event.id in person.going.series
            or event.id in said
            or not _host_ids(event).isdisjoint(ties.coming)
            or (event.org_id, date.title) in seen
            or not ties.may_come(event)
        ):
            continue
        reasons = ties.reasons(open_)
        if not reasons or any(_overlap(date, other) for other in busy):
            continue
        # The help of a course is there every week, and people find it when they need it.
        if event.org.type == "COURSE" and (
            _repeats(date) or repeats_by_title(db, event)
        ):
            continue
        rated.append((sum(weight for weight, _ in reasons), date, reasons[0][1]))
    if not rated:
        return []

    start = min(date.start_datetime for _, date, _ in rated)

    def worth(row: tuple[float, EventOccurrence, str]) -> float:
        score, date, _ = row
        # Less fun for someone who knows nobody there.
        if MEETING.search(date.title) and ties.is_new_to(date.event):
            score -= 2
        days = (date.start_datetime - start) / timedelta(days=1)
        return score + 0.5 * bool(date.event.picture) - days / 10

    chosen: list[Suggestion] = []
    for _, date, reason in sorted(rated, key=worth, reverse=True):
        if len(chosen) < most and not any(
            not _host_ids(date.event).isdisjoint(_host_ids(other.date.event))
            or _overlap(date, other.date)
            for other in chosen
        ):
            chosen.append(Suggestion(date, reason))
    return chosen


def first_weeks(db: Session, person: Person) -> tuple[datetime, datetime]:
    """The first two weeks that someone who joins now is on campus. Before the semester, those begin with their first class."""
    now = datetime.now(timezone.utc)
    begins = min(
        (
            date.start_datetime
            for date in person.dates
            if date.event.source_url == SOC_SOURCE_URL
        ),
        default=None,
    )
    if begins is None and person.schedule:
        begins = db.scalar(
            select(func.min(Event.start_datetime)).where(
                Event.source_url == SOC_SOURCE_URL,
                Event.semester == person.schedule.semester,
                Event.location.startswith("Pittsburgh"),
            )
        )
    if begins is None or begins < now:
        return now, now + TWO_WEEKS
    # In the week before, people are there already.
    first = now if begins - now < timedelta(days=7) else begins
    morning = datetime.combine(first.astimezone(DEFAULT_TZ), time(), DEFAULT_TZ)
    return morning, begins + TWO_WEEKS
