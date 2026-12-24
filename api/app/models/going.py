"""What someone goes to: every date of their class sections and of the events they added, except the single dates they changed."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import and_, delete, exists, or_, select, tuple_
from sqlalchemy.orm import Session, contains_eager

from app.models.models import (
    CalendarSource,
    Event,
    EventOccurrence,
    GoingDate,
    GoingTitle,
    RecurrenceRule,
    Schedule,
    ScheduleOrg,
    UserSavedEvent,
)
from app.models.recurrence_rule import how_it_repeats
from app.models.schedule_org import create_schedule_org
from app.models.schedule_sections import (
    SOC_SOURCE_URL,
    class_events,
    group_sections,
    pick_section,
    schedule_sections,
    section_of,
)


def day_of(start: datetime, timezone: str) -> date:
    return start.astimezone(ZoneInfo(timezone)).date()


@dataclass
class Going:
    # Events gone to on all their dates.
    series: set[int]
    # Those of them that are one date of a meeting gone to every time.
    by_title: set[int]
    # Single dates that differ from that: (event id, day) -> going. The day is None for an event with one date, which can move to another day.
    dates: dict[tuple[int, date | None], bool]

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


HAS_RULE = exists().where(RecurrenceRule.event_id == Event.id)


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
            .join(
                GoingTitle,
                and_(
                    GoingTitle.org_id == Event.org_id, GoingTitle.title == Event.title
                ),
            )
            .where(GoingTitle.user_id == user_id, ~HAS_RULE)
        )
    )
    dates = db.execute(
        select(GoingDate.event_id, GoingDate.day, GoingDate.going, HAS_RULE)
        .join(Event, Event.id == GoingDate.event_id)
        .where(GoingDate.user_id == user_id)
    )
    return Going(
        section_events | set(added) | by_title,
        by_title,
        {
            (event_id, day if repeats else None): going
            for event_id, day, going, repeats in dates
        },
    )


def same_title(event: Event):
    """Selects the ids of the events that are dates of the same meeting, this one included."""
    return select(Event.id).where(
        Event.org_id == event.org_id, Event.title == event.title, ~HAS_RULE
    )


def repeats_by_title(db: Session, event: Event) -> bool:
    if event.recurrence_rules:
        return False
    another = same_title(event).where(Event.id != event.id).limit(1)
    return db.scalar(another) is not None


def how_events_repeat(db: Session, rows) -> dict[int, str]:
    """ "weekly" or "other" for the events that happen more than once, by themselves or as several events with one title. `rows`: dates of events, with the rule of each."""
    repeats = {}
    titles = {}
    for row in rows:
        if row.frequency:
            repeats[row.event_id] = how_it_repeats(row.frequency, row.interval)
        else:
            titles[row.event_id] = (row.org_id, row.title)

    dates = defaultdict(set)
    for org_id, title, start, timezone in db.execute(
        select(
            Event.org_id, Event.title, Event.start_datetime, Event.event_timezone
        ).where(tuple_(Event.org_id, Event.title).in_(set(titles.values())), ~HAS_RULE)
    ):
        dates[org_id, title].add(day_of(start, timezone))
    for event_id, title in titles.items():
        days = dates[title]
        if len(days) > 1:
            first = min(days)
            weekly = all((day - first).days % 7 == 0 for day in days)
            repeats[event_id] = "weekly" if weekly else "other"
    return repeats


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

    user_id = schedule.user_id
    ids = [event.id] if event.recurrence_rules else same_title(event)
    for row in (GoingDate, UserSavedEvent):
        db.execute(delete(row).where(row.user_id == user_id, row.event_id.in_(ids)))
    if not event.recurrence_rules:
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
        db.add(UserSavedEvent(user_id=user_id, event_id=event.id))


def go_on_day(
    db: Session, schedule: Schedule, event: Event, day: date, going: bool
) -> None:
    is_class = event.source_url == SOC_SOURCE_URL
    sections = schedule_sections(db, schedule)[0] if is_class else set()
    usually = event.id in load_going(db, schedule.user_id, sections).series
    of_event = select(GoingDate).where(
        GoingDate.user_id == schedule.user_id, GoingDate.event_id == event.id
    )
    # What was said about an event with one date stays true when it moves.
    change = db.scalar(
        of_event.where(GoingDate.day == day) if event.recurrence_rules else of_event
    )
    if going == usually:
        if change:
            db.delete(change)
    elif change:
        change.going = going
    else:
        db.add(
            GoingDate(user_id=schedule.user_id, event_id=event.id, day=day, going=going)
        )


def forget_class_dates(db: Session, user_id: int, org_id: int) -> None:
    """A class moved for one week was moved from a section that is no longer the one."""
    in_course = select(Event.id).where(
        Event.org_id == org_id, Event.source_url == SOC_SOURCE_URL
    )
    db.execute(
        delete(GoingDate).where(
            GoingDate.user_id == user_id, GoingDate.event_id.in_(in_course)
        )
    )


def choose_section(
    db: Session, schedule: Schedule, org_id: int, semester: str, name: str | None
) -> list[str]:
    """Shows one section of a course in one semester, adding the course if needed. None: the course is not taken then."""
    sections = group_sections(class_events(db, [org_id])).get(semester)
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
