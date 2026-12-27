"""When the followers of a host are free, for the people who run it. Only ever as numbers: nobody learns who is busy, or with what."""

from collections import defaultdict
from datetime import date, datetime, time, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, load_only

from app.models.going import EVERY_TIME, HAS_RULE, Going, day_of, load_waiting
from app.models.models import (
    CalendarSource,
    Event,
    EventOccurrence,
    GoingDate,
    Schedule,
    ScheduleOrg,
)
from app.models.schedule_sections import (
    SOC_SOURCE_URL,
    group_sections,
    resolve_choices,
    untimed_sections,
)
from app.utils.date import DEFAULT_TZ

DAYS = 7
SLOT = timedelta(minutes=15)
SLOTS = 24 * 4
# With fewer followers, a number would say something about one of them.
STEP = 5
MIN_FOLLOWERS = 10


def _followers(db: Session, org_id: int) -> dict[int, Schedule]:
    """The newest schedule of each person who follows this host, by user id."""
    newest = select(func.max(Schedule.id)).where(Schedule.semester.isnot(None))
    schedules = db.scalars(
        select(Schedule)
        .join(ScheduleOrg, ScheduleOrg.schedule_id == Schedule.id)
        .where(
            ScheduleOrg.org_id == org_id,
            Schedule.id.in_(newest.group_by(Schedule.user_id)),
        )
    )
    return {schedule.user_id: schedule for schedule in schedules}


def _class_ids(db: Session, schedules: dict[int, Schedule]) -> dict[int, set[int]]:
    """The events of the class sections each person is in."""
    links = db.execute(
        select(ScheduleOrg.schedule_id, ScheduleOrg.org_id, ScheduleOrg.sections).where(
            ScheduleOrg.schedule_id.in_([s.id for s in schedules.values()])
        )
    ).all()
    events = defaultdict(list)
    for event in db.scalars(
        select(Event)
        .where(
            Event.org_id.in_({link.org_id for link in links}),
            Event.source_url == SOC_SOURCE_URL,
        )
        .options(load_only(Event.org_id, Event.title, Event.semester, Event.location))
        .order_by(Event.start_datetime, Event.id)
    ):
        events[event.org_id].append(event)
    untimed = untimed_sections(db, events)
    terms = {
        org_id: group_sections(of_org, untimed.get(org_id))
        for org_id, of_org in events.items()
    }

    in_schedule = defaultdict(set)
    for link in links:
        choices = resolve_choices(terms.get(link.org_id, {}), link.sections)
        for choice in choices.values():
            for section in choice.chosen:
                in_schedule[link.schedule_id].update(e.id for e in section.events)
    return {user_id: in_schedule[s.id] for user_id, s in schedules.items()}


def _going(db: Session, class_ids: dict[int, set[int]]) -> dict[int, Going]:
    """As load_going, for many people at once."""
    everyone = {
        user_id: Going(set(ids), set(), {}) for user_id, ids in class_ids.items()
    }
    for user_id, event_id in db.execute(
        select(EVERY_TIME.c.user_id, EVERY_TIME.c.event_id)
        .join(Event, Event.id == EVERY_TIME.c.event_id)
        .where(
            EVERY_TIME.c.user_id.in_(everyone),
            Event.source_url.is_distinct_from(SOC_SOURCE_URL),
        )
    ):
        everyone[user_id].series.add(event_id)
    for user_id, event_id, day, going, repeats in db.execute(
        select(
            GoingDate.user_id,
            GoingDate.event_id,
            GoingDate.day,
            GoingDate.going,
            HAS_RULE,
        )
        .join(Event, Event.id == GoingDate.event_id)
        .where(GoingDate.user_id.in_(everyone))
    ):
        everyone[user_id].dates[event_id, day if repeats else None] = going
    events = set().union(*(going.event_ids for going in everyone.values()))
    for user_id, dates in load_waiting(db, events).items():
        if user_id in everyone:
            everyone[user_id].wait(dates)
    return everyone


def _busy_slots(start: datetime, end: datetime, first: datetime) -> int:
    """A bit for each quarter of an hour from `first` on."""
    slots = DAYS * SLOTS
    # What the clock says, so that the week it changes in has days of 24 hours too.
    start, end, first = (
        moment.astimezone(DEFAULT_TZ).replace(tzinfo=None)
        for moment in (start, end, first)
    )
    from_slot = max(0, (start - first) // SLOT)
    to_slot = min(slots, -((first - end) // SLOT))
    if to_slot <= from_slot:
        return 0
    return (1 << to_slot) - (1 << from_slot)


def _round(count: int) -> int:
    return round(count / STEP) * STEP


def free_times(db: Session, org_id: int, sunday: date, minutes: int) -> dict | None:
    """For seven days from `sunday`: how many followers are busy in each quarter of an hour, and how many are free for `minutes` from then on. None with too few followers."""
    schedules = _followers(db, org_id)
    if len(schedules) < MIN_FOLLOWERS:
        return None
    everyone = _going(db, _class_ids(db, schedules))

    first = datetime.combine(sunday, time(), DEFAULT_TZ)
    last = datetime.combine(sunday + timedelta(days=DAYS), time(), DEFAULT_TZ)
    dates = db.execute(
        select(
            EventOccurrence.event_id,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            Event.event_timezone,
        )
        .join(Event, Event.id == EventOccurrence.event_id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .where(
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            Event.id.in_(
                set().union(*(going.event_ids for going in everyone.values()))
            ),
            ~EventOccurrence.is_all_day,
            EventOccurrence.start_datetime < last,
            EventOccurrence.end_datetime > first,
            # A sale that runs for weeks keeps nobody busy.
            EventOccurrence.end_datetime - EventOccurrence.start_datetime
            < timedelta(days=1),
        )
    ).all()
    by_event = defaultdict(list)
    for event_id, start, end, tz in dates:
        by_event[event_id].append((day_of(start, tz), _busy_slots(start, end, first)))

    busy = [0] * (DAYS * SLOTS)
    free = [0] * (DAYS * SLOTS)
    length = (1 << max(1, -(-minutes // 15))) - 1
    for going in everyone.values():
        slots = 0
        for event_id in going.event_ids:
            for day, taken in by_event.get(event_id, ()):
                if going.on(event_id, day):
                    slots |= taken
        for i in range(DAYS * SLOTS):
            busy[i] += slots >> i & 1
            free[i] += not slots >> i & length

    def by_day(counts):
        return [counts[i : i + SLOTS] for i in range(0, len(counts), SLOTS)]

    # Rounded, or the answers before and after someone follows would tell their week apart.
    return {
        "followers": _round(len(everyone)),
        "busy": by_day([_round(count) for count in busy]),
        "free": by_day([_round(count) for count in free]),
    }
