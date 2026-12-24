"""What someone goes to: every date of their class sections and of the events they added, except the single dates they changed."""

from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import and_, delete, inspect, select
from sqlalchemy.orm import Session, joinedload

from app.models.models import (
    Event,
    EventOccurrence,
    GoingDate,
    GoingTitle,
    Schedule,
    ScheduleOrg,
    UserSavedEvent,
)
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
    # Single dates that differ from that: (event id, day) -> going.
    dates: dict[tuple[int, date], bool]

    @property
    def event_ids(self) -> set[int]:
        return self.series | {
            event_id for (event_id, _), on in self.dates.items() if on
        }

    def on(self, event_id: int, day: date) -> bool:
        return self.dates.get((event_id, day), event_id in self.series)

    def skipped_days(self, event_id: int) -> set[date]:
        return {
            day for (id_, day), on in self.dates.items() if id_ == event_id and not on
        }


def load_going(db: Session, user_id: int, section_events: set[int]) -> Going:
    """`section_events`: those of the chosen class sections, from schedule_sections."""
    added = db.scalars(
        select(UserSavedEvent.event_id).where(UserSavedEvent.user_id == user_id)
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
            .where(GoingTitle.user_id == user_id)
        )
    )
    dates = db.scalars(select(GoingDate).where(GoingDate.user_id == user_id))
    return Going(
        section_events | set(added) | by_title,
        by_title,
        {(d.event_id, d.day): d.going for d in dates},
    )


def same_title(event: Event):
    """Selects the ids of the events that are dates of the same meeting, this one included."""
    return select(Event.id).where(
        Event.org_id == event.org_id, Event.title == event.title
    )


def repeats_by_title(db: Session, event: Event) -> bool:
    if event.recurrence_rules:
        return False
    another = same_title(event).where(Event.id != event.id).limit(1)
    return db.scalar(another) is not None


def schedule_going(db: Session, schedule: Schedule) -> Going:
    return load_going(db, schedule.user_id, schedule_sections(db, schedule)[0])


def going_occurrences(db: Session, going: Going) -> list[EventOccurrence]:
    occurrences = (
        db.query(EventOccurrence)
        .filter(EventOccurrence.event_id.in_(going.event_ids))
        .options(joinedload(EventOccurrence.event))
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

    forget_dates = delete(GoingDate).where(GoingDate.user_id == schedule.user_id)
    if repeats_by_title(db, event):
        dates = same_title(event)
        db.execute(forget_dates.where(GoingDate.event_id.in_(dates)))
        db.execute(
            delete(UserSavedEvent).where(
                UserSavedEvent.user_id == schedule.user_id,
                UserSavedEvent.event_id.in_(dates),
            )
        )
        row = GoingTitle(
            user_id=schedule.user_id, org_id=event.org_id, title=event.title
        )
    else:
        db.execute(forget_dates.where(GoingDate.event_id == event.id))
        row = UserSavedEvent(user_id=schedule.user_id, event_id=event.id)

    existing = db.get(type(row), inspect(row).mapper.primary_key_from_instance(row))
    if going and not existing:
        db.add(row)
    elif existing and not going:
        db.delete(existing)


def go_on_day(
    db: Session, schedule: Schedule, event: Event, day: date, going: bool
) -> None:
    is_class = event.source_url == SOC_SOURCE_URL
    sections = schedule_sections(db, schedule)[0] if is_class else set()
    usually = event.id in load_going(db, schedule.user_id, sections).series
    change = db.get(GoingDate, (schedule.user_id, event.id, day))
    if going == usually:
        if change:
            db.delete(change)
    elif change:
        change.going = going
    else:
        db.add(
            GoingDate(user_id=schedule.user_id, event_id=event.id, day=day, going=going)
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
    # A date moved to another section was moved from the section chosen before.
    in_course = select(Event.id).where(
        Event.org_id == org_id, Event.source_url == SOC_SOURCE_URL
    )
    db.execute(
        delete(GoingDate).where(
            GoingDate.user_id == schedule.user_id, GoingDate.event_id.in_(in_course)
        )
    )
    return picks
