"""When the people who answered a plan are free. Everyone with its link sees their names and when each is busy, and only they themselves see with what."""

from collections import defaultdict
from collections.abc import Iterable, Iterator
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.free_times import _class_ids, _going
from app.models.going import day_of
from app.models.models import (
    CalendarSource,
    Event,
    EventOccurrence,
    Organization,
    Plan,
    PlanAnswer,
    Schedule,
    User,
)
from app.models.organization import own_host_name
from app.models.user import name_of
from app.utils.date import DEFAULT_TZ

DAY = timedelta(days=1)
MINUTE = timedelta(minutes=1)
# Busy times are told in quarters of an hour. The exact end of a class would say that it is one.
QUARTER = 15

# {"2027-01-19": [[540, 660]]}, in minutes from midnight on the clock of the plan.
Busy = dict[str, list[list[int]]]


def days_of(plan: Plan) -> list[str]:
    count = (plan.last_day - plan.first_day).days + 1
    return [(plan.first_day + i * DAY).isoformat() for i in range(count)]


def merged(spans: Iterable[Iterable[int]]) -> list[list[int]]:
    """Without the edges between those that touch, which would tell a class from what someone marked."""
    found: list[list[int]] = []
    for start, end in sorted(map(tuple, spans)):
        if found and start <= found[-1][1]:
            found[-1][1] = max(found[-1][1], end)
        else:
            found.append([start, end])
    return found


def _on_days(
    plan: Plan, start: datetime, end: datetime
) -> Iterator[tuple[str, int, int]]:
    """The part of it in each of the days and hours that the plan asks about."""
    zone = ZoneInfo(plan.event_timezone)
    first, last = (at.astimezone(zone).replace(tzinfo=None) for at in (start, end))
    for day in days_of(plan):
        midnight = datetime.fromisoformat(day)
        from_, to = (first - midnight) // MINUTE, -((midnight - last) // MINUTE)
        from_ = max(plan.day_start, from_ // QUARTER * QUARTER)
        to = min(plan.day_end, -(-to // QUARTER) * QUARTER)
        if from_ < to:
            yield day, from_, to


def _newest_schedules(db: Session, user_ids: list[int]) -> dict[int, Schedule]:
    newest = (
        select(func.max(Schedule.id))
        .where(Schedule.user_id.in_(user_ids), Schedule.semester.isnot(None))
        .group_by(Schedule.user_id)
    )
    found = db.scalars(select(Schedule).where(Schedule.id.in_(newest)))
    return {schedule.user_id: schedule for schedule in found}


def _taken(
    db: Session, plan: Plan, user_ids: list[int]
) -> tuple[dict[int, dict[str, list[dict]]], set[int]]:
    """What each of them goes to, by day, and who has classes at all."""
    schedules = _newest_schedules(db, user_ids)
    class_ids = _class_ids(db, schedules) if schedules else {}
    everyone = _going(db, {id_: class_ids.get(id_, set()) for id_ in user_ids})
    # A person is at what they hold under their own name.
    hosts = {own_host_name(id_): id_ for id_ in user_ids}
    for name, event_id in db.execute(
        select(Organization.unique_name, Event.id)
        .join(Event, Event.org_id == Organization.id)
        .where(Organization.unique_name.in_(hosts))
    ):
        everyone[hosts[name]].series.add(event_id)

    zone = ZoneInfo(plan.event_timezone)
    first = datetime.combine(plan.first_day, time(), zone)
    last = datetime.combine(plan.last_day + DAY, time(), zone)
    dates = defaultdict(list)
    for row in db.execute(
        select(
            EventOccurrence.event_id,
            EventOccurrence.start_datetime.label("start"),
            EventOccurrence.end_datetime.label("end"),
            EventOccurrence.title,
            Event.event_timezone,
            Organization.name.label("host"),
            Organization.type.label("host_type"),
        )
        .join(Event, Event.id == EventOccurrence.event_id)
        .join(Organization, Organization.id == Event.org_id)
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
            EventOccurrence.end_datetime - EventOccurrence.start_datetime < DAY,
        )
        .order_by(EventOccurrence.start_datetime)
    ):
        dates[row.event_id].append(row)

    taken: dict[int, dict[str, list[dict]]] = {}
    for user_id, going in everyone.items():
        by_day = taken[user_id] = defaultdict(list)
        for event_id in going.event_ids:
            for row in dates.get(event_id, ()):
                if not going.on(event_id, day_of(row.start, row.event_timezone)):
                    continue
                is_course = row.host_type == "COURSE"
                title = row.host.split(" ")[0] if is_course else row.title
                for day, start, end in _on_days(plan, row.start, row.end):
                    by_day[day].append({"start": start, "end": end, "title": title})
    return taken, {user_id for user_id, ids in class_ids.items() if ids}


def version_of(db: Session, plan: Plan) -> str:
    """Another one after every answer and every change. Whoever has the latest needs nothing more."""
    count, last = db.execute(
        select(func.count(), func.max(PlanAnswer.answered_at)).where(
            PlanAnswer.plan_id == plan.id
        )
    ).one()
    asked = (plan.first_day, plan.last_day, plan.day_start, plan.day_end, plan.minutes)
    facts = (count, last and last.timestamp(), *asked, plan.event_id)
    return "/".join(map(str, facts))


def open_plans(db: Session, user: User) -> list[dict]:
    """Those that someone made or answered and that have no time yet, the newest first. `answers`: how many besides whoever asks."""
    answered = select(PlanAnswer.plan_id).where(PlanAnswer.user_id == user.id)
    answers = (
        select(func.count())
        .where(PlanAnswer.plan_id == Plan.id, PlanAnswer.user_id != Plan.user_id)
        .scalar_subquery()
    )
    today = datetime.now(DEFAULT_TZ).date()
    return [
        {
            "token": token,
            "title": title,
            "is_yours": user_id == user.id,
            "answers": count,
        }
        for token, title, user_id, count in db.execute(
            select(Plan.token, Plan.title, Plan.user_id, answers)
            .where(
                or_(Plan.user_id == user.id, Plan.id.in_(answered)),
                Plan.event_id.is_(None),
                Plan.last_day >= today,
            )
            .order_by(Plan.created_at.desc(), Plan.id.desc())
        )
    ]


def about(db: Session, plan: Plan) -> dict:
    """What the link says to anyone."""
    host = plan.category_id and db.scalar(
        select(Organization.name)
        .join(Organization.categories)
        .filter_by(id=plan.category_id)
    )
    return {
        "title": plan.title,
        "location": plan.location,
        "description": plan.description,
        "asks": name_of(db.get_one(User, plan.user_id)),
        "host": host or None,
        "minutes": plan.minutes,
        "first_day": plan.first_day.isoformat(),
        "last_day": plan.last_day.isoformat(),
        "day_start": plan.day_start,
        "day_end": plan.day_end,
        "timezone": plan.event_timezone,
        "event_id": plan.event_id,
    }


def answers_of(db: Session, plan: Plan, user: User) -> dict:
    """What it says to someone who is signed in: `you`, with what is in the way, and the `people` who answered, without that."""
    answers = {
        answer.user_id: answer
        for answer in db.scalars(
            select(PlanAnswer).where(PlanAnswer.plan_id == plan.id)
        )
    }
    ids = list({*answers, user.id})
    taken, with_classes = _taken(db, plan, ids)
    names = {
        found.id: name_of(found)
        for found in db.scalars(select(User).where(User.id.in_(ids)))
    }

    def marked(user_id: int) -> Busy:
        busy = answers[user_id].busy if user_id in answers else {}
        return {day: busy[day] for day in days_of(plan) if day in busy}

    def busy_of(user_id: int) -> Busy:
        spans = defaultdict(list, {d: list(s) for d, s in marked(user_id).items()})
        for day, sessions in taken[user_id].items():
            spans[day] += [[s["start"], s["end"]] for s in sessions]
        return {day: merged(found) for day, found in spans.items() if found}

    def before_change(user_id: int) -> bool:
        return answers[user_id].answered_at < plan.widened_at

    # Whoever asks is first, and the others keep their place when they answer again.
    in_order = sorted(
        answers, key=lambda id_: (id_ != plan.user_id, names[id_].casefold(), id_)
    )
    return {
        "version": version_of(db, plan),
        "is_yours": plan.user_id == user.id,
        "you": {
            "taken": taken[user.id],
            "marked": marked(user.id) if user.id in answers else None,
            "has_classes": user.id in with_classes,
        },
        "people": [
            {
                "id": user_id,
                "name": names[user_id],
                "is_you": user_id == user.id,
                "busy": busy_of(user_id),
                "has_classes": user_id in with_classes,
                "before_change": before_change(user_id),
            }
            for user_id in in_order
        ],
    }
