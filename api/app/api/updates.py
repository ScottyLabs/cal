"""What changed for someone, for as long as it is news."""

from datetime import date, datetime, time, timedelta, timezone

from flask import Blueprint, abort, g, jsonify
from sqlalchemy import or_, update

from app.api.request import body, short_list
from app.models.models import Update
from app.models.update import (
    ASKS,
    count_waiting,
    feedback_to_dict,
    load_news,
    load_open_claims,
    news_to_dicts,
)
from app.utils.auth import is_site_admin, me
from app.utils.date import DEFAULT_TZ, today

updates_bp = Blueprint("updates", __name__)

MAX_SEEN = 200


def _time(text) -> datetime:
    try:
        at = datetime.fromisoformat(text)
    except (TypeError, ValueError):
        abort(400, "It must be a time that this gave before")
    return at if at.tzinfo else abort(400, "The time needs a timezone")


def is_news(seen_at: datetime | None, start: datetime | None, now: date) -> bool:
    """Until it was seen, and through that day. What was on that day or the next is news until it is over."""
    if not seen_at:
        return True
    seen = seen_at.astimezone(DEFAULT_TZ).date()
    if seen == now or not start:
        return seen == now
    return start.astimezone(DEFAULT_TZ).date() <= seen + timedelta(days=1)


@updates_bp.get("/me/updates")
def get_updates():
    """The changes of what the caller goes to, runs or asked for, soonest first, one for each date of an event. `at` is the time of this answer. Site admins also hear of feedback, and how much is `waiting` for them in all."""
    now, day = datetime.now(timezone.utc), today()
    yesterday = datetime.combine(day - timedelta(days=1), time(), DEFAULT_TZ)
    found = load_news(
        g.db,
        Update.user_id == me().id,
        Update.ready_at <= now,
        or_(Update.seen_at.is_(None), Update.seen_at >= yesterday),
    )
    news = [
        one
        for one in found
        if is_news(one.update.seen_at, one.date and one.date.start_datetime, day)
    ]
    if not is_site_admin():
        return jsonify({"at": now.isoformat(), "updates": news_to_dicts(news)})
    updates = news_to_dicts(news + load_open_claims(g.db, me()))
    waiting = count_waiting(g.db, me())
    if waiting.unsafe or waiting.other:
        updates.append(feedback_to_dict(waiting))
    return jsonify({"at": now.isoformat(), "updates": updates, "waiting": sum(waiting)})


@updates_bp.post("/me/updates/seen")
def see_updates():
    """The caller had {"ids"} on the screen, from an answer of get_updates() with this `at`. One that changed since then is still new. What asks for an answer waits for that."""
    data = body()
    ids, at = short_list(data, "ids", int, MAX_SEEN), _time(data.get("at"))
    g.db.execute(
        update(Update)
        .where(
            Update.id.in_(ids),
            Update.user_id == me().id,
            Update.kind.not_in(ASKS),
            Update.seen_at.is_(None),
            Update.ready_at <= at,
        )
        .values(seen_at=datetime.now(timezone.utc))
    )
    g.db.commit()
    return "", 204
