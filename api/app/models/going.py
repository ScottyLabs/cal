"""What someone goes to: every date of their class sections and of the events they added, except the single dates they changed."""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from itertools import pairwise
from statistics import median_low
from zoneinfo import ZoneInfo

from sqlalchemy import (
    Date,
    and_,
    cast,
    delete,
    exists,
    func,
    or_,
    select,
    tuple_,
    union,
    union_all,
)
from sqlalchemy.orm import Session, contains_eager

from app.models.hosts import HELD, held_by
from app.models.models import (
    CalendarSource,
    Event,
    EventOccurrence,
    GoingDate,
    GoingTitle,
    Organization,
    RecurrenceRule,
    Schedule,
    ScheduleOrg,
    UserSavedEvent,
)
from app.models.organization import own_host_name
from app.models.recurrence_rule import how_it_repeats
from app.models.schedule_org import create_schedule_org
from app.models.schedule_sections import (
    CLASS_SOURCES,
    EXAMS_URL,
    IS_CLASS,
    SOC_SOURCE_URL,
    class_events,
    group_sections,
    pick_section,
    schedule_sections,
    section_of,
    untimed_sections,
)


def day_of(start: datetime, tz: str) -> date:
    return start.astimezone(ZoneInfo(tz)).date()


@dataclass
class Going:
    # Events gone to on all their dates.
    series: set[int]
    # Those of them that are one date of a meeting gone to every time.
    by_title: set[int]
    # Single dates that differ from that: (event id, day) -> going. The day is None for an event with one date, which can move to another day.
    dates: dict[tuple[int, date | None], bool]
    # Those they said yes to when all spots were taken. They do not go there yet.
    waiting: set[tuple[int, date | None]] = field(default_factory=set)

    def wait(self, dates: set[tuple[int, date | None]]) -> None:
        self.waiting |= dates
        self.dates.update(dict.fromkeys(dates, False))

    def waits(self, event_id: int, day: date) -> bool:
        return not self.waiting.isdisjoint({(event_id, day), (event_id, None)})

    @property
    def event_ids(self) -> set[int]:
        return self.series | {
            event_id for (event_id, _), on in self.dates.items() if on
        }

    def on(self, event_id: int, day: date) -> bool:
        for key in ((event_id, day), (event_id, None)):
            if key in self.dates:
                return self.dates[key]
        return event_id in self.series

    def skipped_days(self, event_id: int) -> set[date]:
        return {
            day
            for (id_, day), on in self.dates.items()
            if id_ == event_id and day and not on
        }


HAS_RULE = exists().where(RecurrenceRule.event_id == Event.id).correlate(Event)
# A guest list is for the one event whose page said so, not for others with its title. Nor do those say that there is one only for people with the link.
BY_TITLE = and_(
    ~HAS_RULE,
    ~Event.guest_list,
    Event.is_listed,
    # The final exam of the next semester has the same title.
    Event.source_url.is_distinct_from(EXAMS_URL),
)
OF_TITLE = and_(
    GoingTitle.org_id == Event.org_id, GoingTitle.title == Event.title, BY_TITLE
)


def load_going(db: Session, user_id: int, section_events: set[int]) -> Going:
    """`section_events`: those of the chosen class sections, from schedule_sections."""
    # The app once saved classes like this too. Now the chosen sections say which ones are gone to.
    added = db.scalars(
        select(UserSavedEvent.event_id)
        .join(Event, Event.id == UserSavedEvent.event_id)
        .where(
            UserSavedEvent.user_id == user_id,
            Event.source_url.is_distinct_from(SOC_SOURCE_URL),
        )
    )
    by_title = set(
        db.scalars(
            select(Event.id)
            .join(GoingTitle, OF_TITLE)
            .where(GoingTitle.user_id == user_id)
        )
    )
    # A person is at what they hold under their own name.
    own = set(
        db.scalars(
            select(HELD.c.event_id)
            .join(Organization, Organization.id == HELD.c.org_id)
            .where(Organization.unique_name == own_host_name(user_id))
        )
    )
    dates = db.execute(
        select(GoingDate.event_id, GoingDate.day, GoingDate.going, HAS_RULE)
        .join(Event, Event.id == GoingDate.event_id)
        .where(GoingDate.user_id == user_id)
    )
    going = Going(
        section_events | set(added) | by_title | own,
        by_title,
        {
            (event_id, day if repeats else None): going
            for event_id, day, going, repeats in dates
        },
    )
    going.wait(load_waiting(db, going.event_ids - own).get(user_id, set()))
    return going


def same_title(event: Event):
    """Selects the ids of the events that are dates of the same meeting, this one included."""
    return select(Event.id).where(
        Event.org_id == event.org_id, Event.title == event.title, BY_TITLE
    )


def stands_alone(event: Event) -> bool:
    """Whether its dates are all its own, so that others with its title do not matter."""
    return (
        bool(event.recurrence_rules)
        or event.guest_list
        or not event.is_listed
        or event.source_url == EXAMS_URL
    )


def repeats_by_title(db: Session, event: Event) -> bool:
    if stands_alone(event):
        return False
    another = same_title(event).where(Event.id != event.id).limit(1)
    return db.scalar(another) is not None


def how_days_repeat(days: set[date]) -> str | None:
    """ "weekly", "other" or None, for the days of a meeting that is posted date by date."""
    if len(days) < 2:
        return None
    gaps = [(later - day).days for day, later in pairwise(sorted(days))]
    # A week or two can be left out, but two concerts a month apart are not weekly.
    is_weekly = all(gap % 7 == 0 for gap in gaps) and median_low(gaps) == 7
    return "weekly" if is_weekly else "other"


def how_events_repeat(db: Session, rows) -> dict[int, str | None]:
    """ "weekly" or "other" for the events that happen more than once, by themselves or as several events with one title. `rows`: dates of events, with the rule of each."""
    repeats = {}
    titles = {}
    for row in rows:
        if row.frequency:
            repeats[row.event_id] = how_it_repeats(row.frequency, row.interval)
        elif not row.guest_list and row.is_listed:
            titles[row.event_id] = (row.org_id, row.title)

    dates = defaultdict(set)
    for org_id, title, start, tz in db.execute(
        select(
            Event.org_id, Event.title, Event.start_datetime, Event.event_timezone
        ).where(tuple_(Event.org_id, Event.title).in_(set(titles.values())), BY_TITLE)
    ):
        dates[org_id, title].add(day_of(start, tz))
    for event_id, title in titles.items():
        if how := how_days_repeat(dates[title]):
            repeats[event_id] = how
    return repeats


# Who goes to an event every time, and since when.
EVERY_TIME = union_all(
    select(
        UserSavedEvent.user_id,
        UserSavedEvent.event_id,
        UserSavedEvent.saved_at.label("since"),
    ),
    select(GoingTitle.user_id, Event.id, GoingTitle.saved_at).join(Event, OF_TITLE),
).subquery()


def anyone_goes(db: Session, event: Event) -> bool:
    """On any date, over or to come."""
    every_time = select(EVERY_TIME.c.user_id).where(EVERY_TIME.c.event_id == event.id)
    once = select(GoingDate.user_id).where(
        GoingDate.event_id == event.id, GoingDate.going
    )
    return any(db.scalar(some.limit(1)) is not None for some in (every_time, once))


def load_answers(db: Session, event_ids: Iterable[int]):
    """A function from an event, not a class section, and a day to {user id: since when} for everyone who said yes to that, in the order they did. The day is None for an event with one date."""
    ids = list(event_ids)
    every_time, said = defaultdict(dict), defaultdict(dict)
    for user_id, event_id, since in db.execute(
        select(EVERY_TIME).where(EVERY_TIME.c.event_id.in_(ids))
    ):
        every_time[event_id][user_id] = since
    for user_id, event_id, day, going, since, repeats in db.execute(
        select(
            GoingDate.user_id,
            GoingDate.event_id,
            GoingDate.day,
            GoingDate.going,
            GoingDate.answered_at,
            HAS_RULE,
        )
        .join(Event, Event.id == GoingDate.event_id)
        .where(GoingDate.event_id.in_(ids))
    ):
        said[event_id, day if repeats else None][user_id] = since if going else None

    def in_line(event_id: int, day: date | None) -> dict[int, datetime]:
        answers = every_time[event_id] | said[event_id, day]
        yes = [(since, user_id) for user_id, since in answers.items() if since]
        return {user_id: since for since, user_id in sorted(yes)}

    return in_line


def who_goes(db: Session, event: Event, day: date) -> list[int]:
    """The ids of the users who said yes to an event, not a class section, on this day, in the order they did. The first `spots` of them are in, and the others wait."""
    in_line = load_answers(db, [event.id])
    return list(in_line(event.id, day if event.recurrence_rules else None))


def load_waiting(
    db: Session, event_ids: Iterable[int]
) -> dict[int, set[tuple[int, date | None]]]:
    """Who waits for a spot at these events, by user id: the dates, as in Going."""
    limits = select(Event.id, Event.spots).where(
        Event.id.in_(event_ids), Event.spots.isnot(None)
    )
    spots = {event_id: number for event_id, number in db.execute(limits)}
    waiting = defaultdict(set)
    if not spots:
        return waiting
    in_line = load_answers(db, spots)
    dates = db.execute(
        select(
            EventOccurrence.event_id,
            EventOccurrence.start_datetime,
            Event.event_timezone,
            HAS_RULE,
        )
        .join(Event, Event.id == EventOccurrence.event_id)
        .where(Event.id.in_(spots))
    )
    for event_id, day in {
        (event_id, day_of(start, tz) if repeats else None)
        for event_id, start, tz, repeats in dates
    }:
        for user_id in list(in_line(event_id, day))[spots[event_id] :]:
            waiting[user_id].add((event_id, day))
    return waiting


def count_newcomers(
    db: Session, user_ids: set[int], org_ids: list[int], before: datetime
) -> int:
    """How many of them went to nothing that these hosts held before then. Class sections do not count."""
    local_day = cast(
        func.timezone(Event.event_timezone, EventOccurrence.start_datetime), Date
    )
    answer = and_(
        GoingDate.event_id == Event.id, or_(~HAS_RULE, GoingDate.day == local_day)
    )
    earlier = and_(
        held_by(org_ids),
        ~IS_CLASS,
        EventOccurrence.start_datetime < before,
    )
    once = (
        select(GoingDate.user_id)
        .join(Event, Event.id == GoingDate.event_id)
        .join(EventOccurrence, EventOccurrence.event_id == Event.id)
        .where(earlier, answer, GoingDate.going)
    )
    skipped = exists().where(
        answer, GoingDate.user_id == EVERY_TIME.c.user_id, ~GoingDate.going
    )
    every_time = (
        select(EVERY_TIME.c.user_id)
        .join(Event, Event.id == EVERY_TIME.c.event_id)
        .join(EventOccurrence, EventOccurrence.event_id == Event.id)
        # Someone who starts to go every week was not there in the weeks before.
        .where(earlier, EventOccurrence.end_datetime > EVERY_TIME.c.since, ~skipped)
    )
    return len(user_ids - set(db.scalars(union(once, every_time))))


def schedule_going(db: Session, schedule: Schedule) -> Going:
    return load_going(db, schedule.user_id, schedule_sections(db, schedule)[0])


def going_occurrences(db: Session, going: Going) -> list[EventOccurrence]:
    occurrences = (
        db.query(EventOccurrence)
        .join(EventOccurrence.event)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            EventOccurrence.event_id.in_(going.event_ids),
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
        )
        .options(contains_eager(EventOccurrence.event))
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    )
    return [
        o
        for o in occurrences
        if going.on(o.event_id, day_of(o.start_datetime, o.event.event_timezone))
    ]


def go_every_time(db: Session, schedule: Schedule, event: Event, going: bool) -> None:
    """Adds or removes a whole event. For a class meeting, moves the schedule to its section."""
    if event.source_url == SOC_SOURCE_URL:
        if not going:
            raise ValueError("A class section is left by choosing another one")
        choose_section(
            db, schedule, event.org_id, event.semester, section_of(event.title)
        )
        return
    if event.source_url == EXAMS_URL:
        # It comes with the section, so only a no is kept.
        day = day_of(event.start_datetime, event.event_timezone)
        return go_on_day(db, schedule, event, day, going)

    user_id = schedule.user_id
    now = datetime.now(timezone.utc)
    # Whoever says yes again keeps their place in line.
    since = load_answers(db, [event.id])(event.id, None) if event.guest_list else {}
    ids = (
        [event.id]
        if stands_alone(event)
        else same_title(event).where(
            or_(Event.id == event.id, Event.end_datetime > now)
        )
    )
    dates = delete(GoingDate).where(
        GoingDate.user_id == user_id, GoingDate.event_id.in_(ids)
    )
    # Dates that are over keep their answers, which say who has been here before.
    if event.recurrence_rules:
        dates = dates.where(GoingDate.day >= day_of(now, event.event_timezone))
    db.execute(dates)
    db.execute(
        delete(UserSavedEvent).where(
            UserSavedEvent.user_id == user_id, UserSavedEvent.event_id.in_(ids)
        )
    )
    if not stands_alone(event):
        db.execute(
            delete(GoingTitle).where(
                GoingTitle.user_id == user_id,
                GoingTitle.org_id == event.org_id,
                GoingTitle.title == event.title,
            )
        )
    if not going:
        return
    if repeats_by_title(db, event):
        db.add(GoingTitle(user_id=user_id, org_id=event.org_id, title=event.title))
    else:
        db.add(
            UserSavedEvent(
                user_id=user_id, event_id=event.id, saved_at=since.get(user_id, now)
            )
        )


def go_on_day(
    db: Session, schedule: Schedule, event: Event, day: date, going: bool
) -> None:
    is_class = event.source_url in CLASS_SOURCES
    sections = schedule_sections(db, schedule)[0] if is_class else set()
    usually = event.id in load_going(db, schedule.user_id, sections).series
    of_event = select(GoingDate).where(
        GoingDate.user_id == schedule.user_id, GoingDate.event_id == event.id
    )
    # What was said about an event with one date stays true when it moves.
    change = db.scalar(
        of_event.where(GoingDate.day == day) if event.recurrence_rules else of_event
    )
    now = datetime.now(timezone.utc)
    if change and going and event.guest_list:
        # Whoever comes back is last in line, and whoever says yes again keeps their place.
        if not change.going:
            change.going, change.answered_at = True, now
    elif going == usually:
        if change:
            db.delete(change)
    elif change:
        change.going = going
    else:
        db.add(
            GoingDate(
                user_id=schedule.user_id,
                event_id=event.id,
                day=day,
                going=going,
                answered_at=now,
            )
        )


def forget_class_dates(db: Session, user_id: int, org_id: int) -> None:
    """A class moved for one week was moved from a section that is no longer the one."""
    in_course = select(Event.id).where(Event.org_id == org_id, IS_CLASS)
    db.execute(
        delete(GoingDate).where(
            GoingDate.user_id == user_id, GoingDate.event_id.in_(in_course)
        )
    )


def choose_section(
    db: Session, schedule: Schedule, org_id: int, semester: str, name: str | None
) -> list[str]:
    """Shows one section of a course in one semester, adding the course if needed. None: the course is not taken then."""
    untimed = untimed_sections(db, [org_id]).get(org_id)
    sections = group_sections(class_events(db, [org_id]), untimed).get(semester)
    if not sections:
        raise LookupError("Course is not offered that semester")
    if name is not None and name not in {section.name for section in sections}:
        raise ValueError("Section is not offered")
    link: ScheduleOrg = create_schedule_org(db, schedule_id=schedule.id, org_id=org_id)
    picked = link.sections or {}
    picks = (
        [] if name is None else pick_section(sections, picked.get(semester, []), name)
    )
    link.sections = {**picked, semester: picks}
    forget_class_dates(db, schedule.user_id, org_id)
    return picks
