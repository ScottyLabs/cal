"""What someone goes to: every date of their class sections and of the events they added, except the single dates they changed."""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from itertools import pairwise
from statistics import median_low
from zoneinfo import ZoneInfo

from sqlalchemy import (
    Boolean,
    ColumnElement,
    Date,
    Text,
    and_,
    case,
    cast,
    delete,
    exists,
    func,
    literal_column,
    null,
    or_,
    select,
    true,
    tuple_,
    union,
    union_all,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.dates import dates_of
from app.models.hosts import HELD, held_by
from app.models.models import (
    Admin,
    Event,
    EventOccurrence,
    GoingDate,
    GoingTitle,
    Organization,
    RecurrenceRule,
    Schedule,
    UserSavedEvent,
)
from app.models.organization import own_host_name
from app.models.recurrence_rule import how_it_repeats
from app.models.schedule import add_to_schedule
from app.models.schedule_sections import (
    class_events,
    group_sections,
    pick_section,
    schedule_sections,
    section_of,
    untimed_sections,
)
from app.utils.auth import ORG_ROLES, is_run_by_admin


def day_of(start: datetime, tz: str) -> date:
    return start.astimezone(ZoneInfo(tz)).date()


def day_key(shown: EventOccurrence) -> date | None:
    """The day as in Going: none for an event with one date, which can move."""
    if not shown.event.recurrence_rules:
        return None
    return day_of(shown.start_datetime, shown.event.event_timezone)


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
    # What they run, each with the only category of it that is theirs, if it is not all.
    runs: dict[int, int | None] = field(default_factory=dict)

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
    Event.kind != "exam",
)
OF_TITLE = and_(
    GoingTitle.org_id == Event.org_id, GoingTitle.title == Event.title, BY_TITLE
)


# What fills the columns of an answer that is not about a date.
NO_DATE = (cast(null(), Date), cast(null(), Boolean), cast(null(), Boolean))


def said_by(
    db: Session, user_id: int, section_events: set[int], event_id: int | None = None
) -> tuple[Going, set[int]]:
    """What someone goes to if there is a spot, and the events where that is the question. With `event_id` only what they said about that one."""

    def answers(why: str, *date_columns):
        columns = literal_column(f"'{why}'", Text), Event.id, Event.spots
        return select(*columns, *(date_columns or NO_DATE)).where(
            true() if event_id is None else Event.id == event_id
        )

    found = db.execute(
        union_all(
            # The app once saved classes like this too. Now the chosen sections say which ones are gone to.
            answers("added")
            .join(UserSavedEvent, UserSavedEvent.event_id == Event.id)
            .where(
                UserSavedEvent.user_id == user_id,
                Event.kind != "class",
            ),
            answers("title")
            .join(GoingTitle, OF_TITLE)
            .where(GoingTitle.user_id == user_id),
            # A person is at what they hold under their own name.
            answers("own")
            .join(HELD, HELD.c.event_id == Event.id)
            .join(Organization, Organization.id == HELD.c.org_id)
            .where(Organization.unique_name == own_host_name(user_id)),
            answers("date", GoingDate.day, GoingDate.going, HAS_RULE)
            .join(GoingDate, GoingDate.event_id == Event.id)
            .where(GoingDate.user_id == user_id),
            select(
                literal_column("'runs'", Text),
                Admin.org_id,
                Admin.category_id,
                *NO_DATE,
            ).where(Admin.user_id == user_id, Admin.role.in_(ORG_ROLES)),
        )
    ).all()
    ids = defaultdict(set)
    dates, runs = {}, {}
    for why, id_, spots, day, is_going, repeats in found:
        if why == "runs":
            runs[id_] = spots
            continue
        if why == "date":
            dates[id_, day if repeats else None] = is_going
        else:
            ids[why].add(id_)
        if spots is not None:
            ids["limited"].add(id_)
    series = section_events | ids["added"] | ids["title"] | ids["own"]
    going = Going(series, ids["title"], dates, runs=runs)
    return going, ids["limited"] & going.event_ids - ids["own"]


def load_going(db: Session, user_id: int, section_events: set[int]) -> Going:
    """`section_events`: those of the chosen class sections, from schedule_sections."""
    going, limited = said_by(db, user_id, section_events)
    if limited:
        going.wait(load_waiting(db, limited).get(user_id, set()))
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
        or event.kind == "exam"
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


def how_events_repeat(
    db: Session, dates: Iterable[EventOccurrence]
) -> dict[int, str | None]:
    """ "weekly" or "other" for the events that happen more than once, by themselves or as several events with one title."""
    repeats = {}
    titles = {}
    for event in {date_.event_id: date_.event for date_ in dates}.values():
        for rule in event.recurrence_rules:
            repeats[event.id] = how_it_repeats(rule)
        if not stands_alone(event):
            titles[event.id] = (event.org_id, event.title)
    if not titles:
        return repeats

    days = defaultdict(set)
    for org_id, title, start, tz in db.execute(
        select(
            Event.org_id, Event.title, Event.start_datetime, Event.event_timezone
        ).where(tuple_(Event.org_id, Event.title).in_(set(titles.values())), BY_TITLE)
    ):
        days[org_id, title].add(day_of(start, tz))
    for event_id, title in titles.items():
        if how := how_days_repeat(days[title]):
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


def _is_guest(user_id):
    """Whoever holds the event is there without a spot, and on no list of who comes. In a query with an Event."""
    return ~exists().where(Admin.user_id == user_id, is_run_by_admin()).correlate(
        Event, user_id.table
    )


def go_as_host(db: Session, user_id: int, event: Event) -> None:
    """Whoever puts on an event for a club goes to it, every time. The others who run the club only see that it is on: they can be many, with an event every day."""
    db.execute(
        insert(UserSavedEvent)
        .values(user_id=user_id, event_id=event.id)
        .on_conflict_do_nothing()
    )


def anyone_goes(db: Session, event: Event) -> bool:
    """Any guest, on any date, over or to come."""
    every_time = (
        select(EVERY_TIME.c.user_id)
        .join(Event, Event.id == EVERY_TIME.c.event_id)
        .where(Event.id == event.id, _is_guest(EVERY_TIME.c.user_id))
    )
    once = (
        select(GoingDate.user_id)
        .join(Event, Event.id == GoingDate.event_id)
        .where(Event.id == event.id, GoingDate.going, _is_guest(GoingDate.user_id))
    )
    return any(db.scalar(some.limit(1)) is not None for some in (every_time, once))


def load_answers(db: Session, event_ids: Iterable[int], with_hosts: bool = False):
    """A function from an event, not a class section, and a day to {user id: since when} for every guest who said yes to that, in the order they did. The day is None for an event with one date."""
    ids = list(event_ids)

    def said_yes(user_id):
        return true() if with_hosts else _is_guest(user_id)

    every_time, said = defaultdict(dict), defaultdict(dict)
    for user_id, event_id, since, day, going, repeats in db.execute(
        union_all(
            select(*EVERY_TIME.c, *NO_DATE)
            .join(Event, Event.id == EVERY_TIME.c.event_id)
            .where(Event.id.in_(ids), said_yes(EVERY_TIME.c.user_id)),
            select(
                GoingDate.user_id,
                GoingDate.event_id,
                GoingDate.answered_at,
                GoingDate.day,
                GoingDate.going,
                HAS_RULE,
            )
            .join(Event, Event.id == GoingDate.event_id)
            .where(Event.id.in_(ids), said_yes(GoingDate.user_id)),
        )
    ):
        if going is None:
            every_time[event_id][user_id] = since
        else:
            said[event_id, day if repeats else None][user_id] = since if going else None

    def in_line(event_id: int, day: date | None) -> dict[int, datetime]:
        answers = every_time[event_id] | said[event_id, day]
        yes = [(since, user_id) for user_id, since in answers.items() if since]
        return {user_id: since for since, user_id in sorted(yes)}

    return in_line


def who_goes(db: Session, event: Event, day: date) -> list[int]:
    """The ids of the guests who said yes to an event, not a class section, on this day, in the order they did. The first `spots` of them are in, and the others wait."""
    in_line = load_answers(db, [event.id])
    return list(in_line(event.id, day if event.recurrence_rules else None))


def load_waiting(
    db: Session, event_ids: Iterable[int]
) -> dict[int, set[tuple[int, date | None]]]:
    """Who waits for a spot at these events, by user id: the dates, as in Going."""
    dates = db.execute(
        select(
            Event.id,
            Event.spots,
            Event.event_timezone,
            HAS_RULE,
            EventOccurrence.start_datetime,
        )
        .join(EventOccurrence, EventOccurrence.event_id == Event.id)
        .where(Event.id.in_(event_ids), Event.spots.isnot(None))
    )
    limits = {
        (event_id, day_of(start, tz) if repeats else None): spots
        for event_id, spots, tz, repeats, start in dates
    }
    waiting = defaultdict(set)
    if not limits:
        return waiting
    in_line = load_answers(db, {event_id for event_id, _ in limits})
    for (event_id, day), spots in limits.items():
        for user_id in list(in_line(event_id, day))[spots:]:
            waiting[user_id].add((event_id, day))
    return waiting


# With fewer people, how many go makes an event look empty.
CROWD = 10
# So many spots, or a fifth of them, are few.
FEW_SPOTS = 5


def crowds(
    db: Session, *which: ColumnElement[bool]
) -> dict[tuple[int, date], dict[str, int]]:
    """What a list says about who goes to the dates to come of `which` events, by event and day: {"going": 34} from CROWD people on, or {"left": 3} where few spots are left. Counted in the database, because most events have nothing to say."""

    def of_event(table):
        return and_(Event.id == table.event_id, Event.kind == "event", *which)

    every = (
        select(EVERY_TIME.c.user_id, EVERY_TIME.c.event_id)
        .join(Event, of_event(EVERY_TIME.c))
        .where(_is_guest(EVERY_TIME.c.user_id))
        .distinct()
        .cte("every")
    )
    usual = (
        select(every.c.event_id, func.count().label("people"))
        .group_by(every.c.event_id)
        .subquery()
    )
    is_usual = exists().where(
        every.c.user_id == GoingDate.user_id, every.c.event_id == GoingDate.event_id
    )
    day = case((HAS_RULE, GoingDate.day))
    changes = (
        select(
            GoingDate.event_id,
            day.label("day"),
            func.sum(
                case(
                    (and_(GoingDate.going, ~is_usual), 1),
                    (and_(~GoingDate.going, is_usual), -1),
                    else_=0,
                )
            ).label("people"),
        )
        .join(Event, of_event(GoingDate))
        .where(_is_guest(GoingDate.user_id))
        .group_by(GoingDate.event_id, day)
        .subquery()
    )
    on = cast(func.timezone(Event.event_timezone, EventOccurrence.start_datetime), Date)
    people = func.coalesce(usual.c.people, 0) + func.coalesce(changes.c.people, 0)
    left = Event.spots - people
    found = db.execute(
        select(Event.id, on, people, left)
        .join(EventOccurrence, EventOccurrence.event_id == Event.id)
        .outerjoin(usual, usual.c.event_id == Event.id)
        .outerjoin(
            changes,
            and_(
                changes.c.event_id == Event.id,
                or_(changes.c.day.is_(None), changes.c.day == on),
            ),
        )
        .where(
            *which,
            Event.kind == "event",
            EventOccurrence.over_at > func.now(),
            case(
                (Event.spots.is_(None), people >= CROWD),
                else_=left <= func.greatest(FEW_SPOTS, Event.spots / 5),
            ),
        )
    )
    return {
        (event_id, day): {"going": going} if free is None else {"left": max(0, free)}
        for event_id, day, going, free in found
    }


def count_newcomers(
    db: Session, user_ids: set[int], org_ids: list[int], before: datetime
) -> int:
    """How many of them went to nothing that these hosts held before then. Class sections do not count."""
    if not user_ids:
        return 0
    local_day = cast(
        func.timezone(Event.event_timezone, EventOccurrence.start_datetime), Date
    )
    answer = and_(
        GoingDate.event_id == Event.id, or_(~HAS_RULE, GoingDate.day == local_day)
    )
    earlier = and_(
        held_by(org_ids),
        ~Event.is_class,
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
        .where(earlier, EventOccurrence.over_at > EVERY_TIME.c.since, ~skipped)
    )
    return len(user_ids - set(db.scalars(union(once, every_time))))


def schedule_going(db: Session, schedule: Schedule) -> Going:
    return load_going(db, schedule.user_id, schedule_sections(db, schedule)[0])


def going_occurrences(
    db: Session, going: Going, since: datetime | None = None
) -> list[EventOccurrence]:
    """The dates they go to, or only those that end after `since`."""
    dates = dates_of(db, Event.id.in_(going.event_ids), first=since)
    return [
        date_
        for date_ in dates
        if going.on(
            date_.event_id, day_of(date_.start_datetime, date_.event.event_timezone)
        )
    ]


def go_every_time(db: Session, schedule: Schedule, event: Event, going: bool) -> None:
    """Adds or removes a whole event. For a class meeting, moves the schedule to its section."""
    if event.kind == "class":
        if not going:
            raise ValueError("A class section is left by choosing another one")
        choose_section(
            db, schedule, event.org_id, event.semester, section_of(event.title)
        )
        return
    if event.kind == "exam":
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
        else same_title(event).where(or_(Event.id == event.id, Event.over_at > now))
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
    sections = schedule_sections(db, schedule)[0] if event.is_class else set()
    usually = event.id in said_by(db, schedule.user_id, sections, event.id)[0].series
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
        change.going, change.answers = going, None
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
    in_course = select(Event.id).where(Event.org_id == org_id, Event.is_class)
    db.execute(
        delete(GoingDate).where(
            GoingDate.user_id == user_id, GoingDate.event_id.in_(in_course)
        )
    )
    # An evening of a lecture that they went to every week.
    db.execute(
        delete(UserSavedEvent).where(
            UserSavedEvent.user_id == user_id, UserSavedEvent.event_id.in_(in_course)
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
    link = add_to_schedule(db, schedule, org_id)
    picked = link.sections or {}
    picks = (
        [] if name is None else pick_section(sections, picked.get(semester, []), name)
    )
    link.sections = {**picked, semester: picks}
    # Their courses are all that a new semester asks for.
    if picks and schedule.setup == "term":
        schedule.setup = None
    forget_class_dates(db, schedule.user_id, org_id)
    return picks
