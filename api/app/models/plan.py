"""When the people who answered a plan are free. Everyone with its link sees their names and when each is busy, for the days and hours that they answered about, and only they themselves see with what."""

from collections import defaultdict
from collections.abc import Iterable, Iterator
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.dates import DAY
from app.models.free_times import NEWEST, busy_dates, class_ids, load_everyone
from app.models.going import day_of
from app.models.hosts import HELD
from app.models.models import (
    Event,
    Organization,
    Plan,
    PlanAnswer,
    Schedule,
    User,
)
from app.models.organization import own_host_name
from app.models.user import name_of
from app.utils.date import DEFAULT_TZ

MINUTE = timedelta(minutes=1)
# Busy times are told in quarters of an hour. The exact end of a class would say that it is one.
QUARTER = 15

# {"2027-01-19": [[540, 660]]}, in minutes from midnight on the clock of the plan.
Busy = dict[str, list[list[int]]]


def days_of(plan: Plan) -> list[str]:
    count = (plan.last_day - plan.first_day).days + 1
    return [(plan.first_day + i * DAY).isoformat() for i in range(count)]


def asked_now(plan: Plan) -> dict[str, list[int]]:
    """What someone who answers now is asked about, see PlanAnswer."""
    return {day: [plan.day_start, plan.day_end] for day in days_of(plan)}


def is_over(plan: Plan) -> bool:
    return plan.last_day < datetime.now(ZoneInfo(plan.event_timezone)).date()


def merged(spans: Iterable[Iterable[int]]) -> list[list[int]]:
    """Without the edges between those that touch, which would tell a class from what someone marked."""
    found: list[list[int]] = []
    for start, end in sorted(map(tuple, spans)):
        if found and start <= found[-1][1]:
            found[-1][1] = max(found[-1][1], end)
        else:
            found.append([start, end])
    return found


def without(span: list[int], gaps: list[list[int]]) -> Iterator[list[int]]:
    """What is left of it. `gaps`: as from merged()."""
    start, end = span
    for first, last in gaps:
        if first >= end or last <= start:
            continue
        if start < first:
            yield [start, first]
        start = last
    if start < end:
        yield [start, end]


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


def _taken(
    db: Session, plan: Plan, user_ids: list[int]
) -> tuple[dict[int, dict[str, list[dict]]], set[int]]:
    """What each of them goes to, by day, and who has classes at all."""
    theirs = Schedule.user_id.in_(user_ids)
    classes = class_ids(db, Schedule.id.in_(NEWEST.where(theirs)))
    everyone = load_everyone(db, {id_: classes.get(id_, set()) for id_ in user_ids})
    # A person is at what they hold under their own name.
    hosts = {own_host_name(id_): id_ for id_ in user_ids}
    for name, event_id in db.execute(
        select(Organization.unique_name, HELD.c.event_id)
        .join(HELD, HELD.c.org_id == Organization.id)
        .where(Organization.unique_name.in_(hosts))
    ):
        everyone[hosts[name]].series.add(event_id)

    zone = ZoneInfo(plan.event_timezone)
    first = datetime.combine(plan.first_day, time(), zone)
    last = datetime.combine(plan.last_day + DAY, time(), zone)
    dates = busy_dates(db, everyone, first, last)

    taken: dict[int, dict[str, list[dict]]] = {}
    for user_id, going in everyone.items():
        by_day = taken[user_id] = defaultdict(list)
        event_ids = going.event_ids
        for date_ in dates:
            event, start_at = date_.event, date_.start_datetime
            if event.id in event_ids and going.on(
                event.id, day_of(start_at, event.event_timezone)
            ):
                host = event.org
                is_course = host.type == "COURSE"
                title = host.name.split(" ")[0] if is_course else date_.title
                for day, start, end in _on_days(plan, start_at, date_.end_datetime):
                    by_day[day].append({"start": start, "end": end, "title": title})
    return taken, {user_id for user_id, ids in classes.items() if ids}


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
    event = db.get(Event, plan.event_id) if plan.event_id else None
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
        # Whoever was asked for a time may see what came of it.
        "event_key": event.key if event else None,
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

    def marked(user_id: int, what: str) -> Busy:
        times = getattr(answers[user_id], what) if user_id in answers else {}
        return {day: times[day] for day in days_of(plan) if day in times}

    def asked_of(user_id: int) -> dict[str, list[int]]:
        """What they answered about of what is asked now."""
        asked = answers[user_id].asked
        return {day: asked[day] for day in days_of(plan) if day in asked}

    def busy_of(user_id: int) -> Busy:
        busy = marked(user_id, "busy")
        spans = defaultdict(list, {day: list(times) for day, times in busy.items()})
        skips = marked(user_id, "skips")
        for day, sessions in taken[user_id].items():
            for one in sessions:
                spans[day] += without([one["start"], one["end"]], skips.get(day, []))
        busy = {}
        for day, (first, last) in asked_of(user_id).items():
            asked = [
                [max(start, first), min(end, last)]
                for start, end in spans[day]
                if start < last and end > first
            ]
            if asked:
                busy[day] = merged(asked)
        return busy

    # Whoever asks is first, and the others keep their place when they answer again.
    in_order = sorted(
        answers, key=lambda id_: (id_ != plan.user_id, names[id_].casefold(), id_)
    )
    return {
        "is_yours": plan.user_id == user.id,
        "you": {
            "taken": taken[user.id],
            "marked": marked(user.id, "busy") if user.id in answers else None,
            "skips": marked(user.id, "skips"),
            "has_classes": user.id in with_classes,
        },
        "people": [
            {
                "id": user_id,
                "name": names[user_id],
                "is_you": user_id == user.id,
                "busy": busy_of(user_id),
                "has_classes": user_id in with_classes,
                "asked": asked_of(user_id),
            }
            for user_id in in_order
        ],
    }
