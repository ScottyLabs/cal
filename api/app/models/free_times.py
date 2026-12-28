"""When the followers of a host are free, for the people who run it. Only ever as numbers: nobody learns who is busy, or with what."""

from collections import defaultdict
from datetime import date, datetime, time, timedelta

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session, load_only

from app.models.dates import DAY, dates_of
from app.models.going import EVERY_TIME, HAS_RULE, Going, day_of, load_waiting
from app.models.models import (
    Event,
    EventOccurrence,
    GoingDate,
    Schedule,
    ScheduleOrg,
)
from app.models.schedule_sections import (
    event_ids,
    group_sections,
    resolve_choices,
    split_exams,
    untimed_sections,
)
from app.utils.date import DEFAULT_TZ

DAYS = 7
SLOT = timedelta(minutes=15)
SLOTS = 24 * 4
# With fewer followers, a number would say something about one of them.
STEP = 5
MIN_FOLLOWERS = 10


# The newest schedule of each person.
NEWEST = (
    select(func.max(Schedule.id))
    .where(Schedule.semester.isnot(None))
    .group_by(Schedule.user_id)
    .correlate(None)
)


def class_ids(db: Session, *which: ColumnElement[bool]) -> dict[int, set[int]]:
    """The events of the class sections that are in these schedules, by user id. Without one that follows nothing."""
    links = db.execute(
        select(Schedule.user_id, ScheduleOrg.org_id, ScheduleOrg.sections)
        .join(ScheduleOrg, ScheduleOrg.schedule_id == Schedule.id)
        .where(*which)
    ).all()
    columns = Event.org_id, Event.title, Event.semester, Event.location, Event.kind
    events, exams = split_exams(
        db.scalars(
            select(Event)
            .where(
                Event.org_id.in_({link.org_id for link in links}),
                Event.kind.in_(("class", "exam")),
            )
            .options(load_only(*columns))
            .order_by(Event.start_datetime, Event.id)
        )
    )
    untimed = untimed_sections(db, events)
    terms = {
        org_id: group_sections(of_org, untimed.get(org_id))
        for org_id, of_org in events.items()
    }

    found = defaultdict(set)
    for link in links:
        choices = resolve_choices(terms.get(link.org_id, {}), link.sections)
        found[link.user_id] |= event_ids(choices, exams[link.org_id])
    return found


def load_everyone(db: Session, classes: dict[int, set[int]]) -> dict[int, Going]:
    """As load_going, for many people at once."""
    everyone = {user_id: Going(set(ids), set(), {}) for user_id, ids in classes.items()}
    for user_id, event_id in db.execute(
        select(EVERY_TIME.c.user_id, EVERY_TIME.c.event_id)
        .join(Event, Event.id == EVERY_TIME.c.event_id)
        .where(
            EVERY_TIME.c.user_id.in_(everyone),
            Event.kind != "class",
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


def busy_dates(
    db: Session, everyone: dict[int, Going], first: datetime, last: datetime
) -> list[EventOccurrence]:
    """The dates in between of all that these people go to, if it keeps them busy."""
    ids = set().union(*(going.event_ids for going in everyone.values()))
    dates = dates_of(
        db, Event.id.in_(ids), Event.is_switched_on, first=first, last=last
    )
    # A sale that runs for weeks keeps nobody busy.
    return [
        date_
        for date_ in dates
        if not date_.is_all_day and date_.end_datetime - date_.start_datetime < DAY
    ]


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
    follow = select(ScheduleOrg.schedule_id).where(ScheduleOrg.org_id == org_id)
    is_theirs = Schedule.id.in_(follow.correlate(None))
    followers = class_ids(db, Schedule.id.in_(NEWEST), is_theirs)
    if len(followers) < MIN_FOLLOWERS:
        return None
    everyone = load_everyone(db, followers)

    first = datetime.combine(sunday, time(), DEFAULT_TZ)
    last = datetime.combine(sunday + timedelta(days=DAYS), time(), DEFAULT_TZ)
    by_event = defaultdict(list)
    for date_ in busy_dates(db, everyone, first, last):
        start, end = date_.start_datetime, date_.end_datetime
        day = day_of(start, date_.event.event_timezone)
        by_event[date_.event_id].append((day, _busy_slots(start, end, first)))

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
