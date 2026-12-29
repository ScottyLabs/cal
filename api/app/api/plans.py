"""Finding a time: an event that has none yet, and when the people with its link are free."""

import hashlib
import json
import secrets
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import func, select

from app.api.request import body
from app.models.limits import count_action
from app.models.models import (
    Category,
    Event,
    Organization,
    Plan,
    PlanAnswer,
    User,
    UserSavedEvent,
)
from app.models.organization import own_host_name
from app.models.plan import (
    QUARTER,
    about,
    answers_of,
    asked_now,
    days_of,
    is_over,
    merged,
    open_plans,
)
from app.models.recurrence_rule import with_days
from app.services.event_fields import check_repeats, checked
from app.services.hosting import add_event, where
from app.services.updates import tell_time
from app.utils.auth import current_user, me, public
from app.utils.date import parse_day, parse_time

plans_bp = Blueprint("plans", __name__)

TEXTS = ("title", "location", "description")
MAX_DAYS = 14
MAX_PEOPLE = 50
MIDNIGHT = 24 * 60
# In a day. Even every other quarter of an hour is less.
MAX_SPANS = MIDNIGHT // QUARTER


def _find(db, token: str, lock: bool = False) -> Plan:
    plan = db.scalar(
        select(Plan).where(Plan.token == token).with_for_update(of=Plan)
        if lock
        else select(Plan).where(Plan.token == token)
    )
    return plan or abort(404, "Plan not found")


def _find_open(db, token: str) -> Plan:
    """Locked, so that nobody answers while a time is chosen."""
    plan = _find(db, token, lock=True)
    if plan.event_id:
        abort(409, "The time was chosen")
    return plan


def _find_own(db, token: str) -> Plan:
    plan = _find_open(db, token)
    if plan.user_id != me().id:
        abort(403)
    return plan


def _is_minutes(value) -> bool:
    return type(value) is int and 0 <= value <= MIDNIGHT and value % QUARTER == 0


def _minutes(data: dict, name: str) -> int:
    value = data.get(name)
    if not _is_minutes(value):
        abort(400, f"{name} must be minutes of a day in steps of {QUARTER}")
    return int(value or 0)


def _repeats(plan: Plan, repeats) -> dict | None:
    """As with an event, without the days."""
    if repeats is None:
        return None
    zone = ZoneInfo(plan.event_timezone)
    last = datetime.combine(plan.last_day, time(), zone)
    check_repeats(repeats, last)
    count, until = repeats.get("count"), repeats.get("until")
    if until and parse_time(until) < last:
        abort(400, "It would end before last_day")
    return {
        "frequency": repeats["frequency"],
        "interval": repeats.get("interval") or 1,
        "count": count,
        "until": until,
        "skips_days_off": repeats.get("skips_days_off", False),
    }


def _set_when(plan: Plan, data: dict) -> None:
    """The days and hours that are asked about, how long the event is and how it repeats."""
    first, last = parse_day(data.get("first_day")), parse_day(data.get("last_day"))
    if not first or not last or not 0 <= (last - first).days < MAX_DAYS:
        abort(400, f"first_day and last_day must be dates, for {MAX_DAYS} days at most")
    today = datetime.now(ZoneInfo(plan.event_timezone)).date()
    if last < today or first > today + timedelta(days=366):
        abort(400, "The days must be in the next year")
    minutes, start, end = (
        _minutes(data, name) for name in ("minutes", "day_start", "day_end")
    )
    if not 0 < minutes <= end - start:
        abort(400, "The event does not fit between day_start and day_end")
    plan.first_day, plan.last_day = first, last
    plan.minutes, plan.day_start, plan.day_end = minutes, start, end
    plan.repeats = _repeats(plan, data.get("repeats"))


@plans_bp.post("/plans")
def create_plan():
    """`title`, `location`, `description`, `poster`, `event_timezone`, and `org_id` for a host as with an event. With `minutes`, `first_day`, `last_day`, `day_start` and `day_end`, and `repeats` as with an event, but without its days: those come with the time. Whoever makes it has answered, with what is in their schedule."""
    db = g.db
    data = body()
    names = (*TEXTS, "event_timezone")
    fields = checked(
        {name: data.get(name) or "" for name in names} | {"poster": data.get("poster")}
    )
    category_id = None
    if data.get("org_id") is not None or data.get("category_id") is not None:
        _, category_id = where(db, data)
    count_action(db, "plan")
    plan = Plan(
        **fields,
        token=secrets.token_urlsafe(12),
        user_id=me().id,
        category_id=category_id,
    )
    _set_when(plan, data)
    db.add(plan)
    db.flush()
    db.add(PlanAnswer(plan_id=plan.id, user_id=me().id, busy={}, asked=asked_now(plan)))
    db.commit()
    return jsonify({"token": plan.token}), 201


@plans_bp.get("/plans")
def get_plans():
    """Those of the caller that have no time yet, see open_plans. Whoever lost the link finds it again."""
    return jsonify(open_plans(g.db, me()))


@plans_bp.get("/plans/<token>")
@public
def get_plan(token: str):
    """What it is about, for anyone with the link. Who is free when is for people who are signed in, until its days are over. With the `version` that someone has already as `known`, nothing until there is another one."""
    db = g.db
    plan = _find(db, token)
    user = current_user()
    if not user or plan.event_id or is_over(plan):
        return jsonify(about(db, plan))
    answer = {**about(db, plan), **answers_of(db, plan, user)}
    # Of all that it says, because people get busy without answering again.
    text = json.dumps(answer, sort_keys=True).encode()
    version = hashlib.sha256(text).hexdigest()[:16]
    if request.args.get("known") == version:
        return "", 204
    return jsonify({**answer, "version": version})


@plans_bp.patch("/plans/<token>")
def update_plan(token: str):
    """Other days, hours, another length or way to repeat, all of them at once, and any of `title`, `location` and `description`. Answers stay, for what they were about. Whoever changes it has answered."""
    db = g.db
    plan = _find_own(db, token)
    data = body()
    _set_when(plan, data)
    texts = {name: data[name] for name in TEXTS if name in data}
    for name, value in checked(texts).items():
        setattr(plan, name, value)
    if own := db.get(PlanAnswer, (plan.id, me().id)):
        own.asked = asked_now(plan)
    db.commit()
    return "", 204


@plans_bp.delete("/plans/<token>")
def delete_plan(token: str):
    db = g.db
    db.delete(_find_own(db, token))
    db.commit()
    return "", 204


def _times(name: str) -> dict:
    times = body().get(name, {})
    if not isinstance(times, dict) or not all(
        isinstance(spans, list)
        and len(spans) <= MAX_SPANS
        and all(
            isinstance(span, list)
            and len(span) == 2
            and all(map(_is_minutes, span))
            and span[0] < span[1]
            for span in spans
        )
        for spans in times.values()
    ):
        abort(400, f"{name} must have a list of times for each day")
    return times


@plans_bp.put("/plans/<token>/answer")
def put_answer(token: str):
    """When the caller cannot, besides what is in their schedule: {"busy": {"2027-01-19": [[540, 660]]}}, in minutes from midnight. `skips`: the same for when they can although something of theirs is on."""
    db = g.db
    times = {what: _times(what) for what in ("busy", "skips")}
    plan = _find_open(db, token)
    if is_over(plan):
        abort(409, "These days are over")
    # The days can have changed since the page was opened.
    busy, skips = (
        {day: merged(spans[day]) for day in days_of(plan) if spans.get(day)}
        for spans in times.values()
    )
    answer = db.get(PlanAnswer, (plan.id, me().id))
    if not answer:
        count = select(func.count()).where(PlanAnswer.plan_id == plan.id)
        if (db.scalar(count) or 0) >= MAX_PEOPLE:
            abort(409, f"{MAX_PEOPLE} people have answered already")
        answer = PlanAnswer(plan_id=plan.id, user_id=me().id)
        db.add(answer)
    answer.busy, answer.skips, answer.asked = busy, skips, asked_now(plan)
    answer.answered_at = datetime.now(timezone.utc)
    db.commit()
    return "", 204


@plans_bp.delete("/plans/<token>/answers/<int:user_id>")
def delete_answer(token: str, user_id: int):
    """One's own, or for whoever asks that of anyone."""
    db = g.db
    plan = _find_open(db, token)
    if me().id not in (user_id, plan.user_id):
        abort(403)
    if answer := db.get(PlanAnswer, (plan.id, user_id)):
        db.delete(answer)
        db.commit()
    return "", 204


@plans_bp.post("/plans/<token>/event")
def choose_time(token: str):
    """Makes it an event at `start`, only for people with the link. Everyone who answered goes, every time if it repeats, and hears of it."""
    db = g.db
    try:
        start = parse_time(str(body().get("start")))
    except (AttributeError, TypeError, ValueError):
        abort(400, "Invalid start")
    plan = _find(db, token, lock=True)
    if plan.user_id != me().id:
        abort(403)
    if plan.event_id:
        event = db.get(Event, plan.event_id)
        return jsonify({"event_id": plan.event_id, "key": event and event.key})
    if not _is_asked(plan, start):
        abort(400, "start must be in the days and hours of the plan")

    host = {}
    if plan.category_id:
        category = db.get_one(Category, plan.category_id)
        host = {"org_id": category.org_id, "category_id": category.id}
    org_id, category_id = where(db, host)
    fields = {
        "title": plan.title,
        "location": plan.location,
        "description": plan.description,
        "poster": plan.poster,
        "event_timezone": plan.event_timezone,
        "start_datetime": start,
        "end_datetime": start + timedelta(minutes=plan.minutes),
        "is_all_day": False,
        "is_listed": False,
        "category_id": category_id,
    }
    org = db.get_one(Organization, org_id)
    there = start.astimezone(ZoneInfo(plan.event_timezone))
    event = add_event(db, org, fields, plan.repeats and with_days(plan.repeats, there))
    people = db.scalars(select(PlanAnswer.user_id).where(PlanAnswer.plan_id == plan.id))
    # Whoever chose the time is there too. Under their own name they are anyway.
    is_own = org.unique_name == own_host_name(me().id)
    guests = {*people} - {me().id} if is_own else {*people, me().id}
    db.add_all(UserSavedEvent(user_id=id_, event_id=event.id) for id_ in guests)
    plan.event_id = event.id
    # They were only for finding the time.
    db.query(PlanAnswer).filter_by(plan_id=plan.id).delete()
    db.flush()
    others = db.scalars(select(User).where(User.id.in_(guests), User.id != me().id))
    tell_time(db, event, others, me())
    db.commit()
    return jsonify({"event_id": event.id, "key": event.key}), 201


def _is_asked(plan: Plan, start: datetime) -> bool:
    there = start.astimezone(ZoneInfo(plan.event_timezone))
    minutes = there.hour * 60 + there.minute
    day: date = there.date()
    return (
        plan.first_day <= day <= plan.last_day
        and plan.day_start <= minutes <= plan.day_end - plan.minutes
    )
