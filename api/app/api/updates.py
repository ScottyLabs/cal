"""What changed for someone since they last looked."""

from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import or_, update

from app.api.request import body, short_list
from app.models.models import Update
from app.models.update import ASKS, load_news, load_open_claims, news_to_dicts
from app.utils.auth import is_site_admin, me

updates_bp = Blueprint("updates", __name__)

MAX_SEEN = 200


def _time(text) -> datetime:
    try:
        at = datetime.fromisoformat(text)
    except (TypeError, ValueError):
        abort(400, "It must be a time that this gave before")
    return at if at.tzinfo else abort(400, "The time needs a timezone")


@updates_bp.get("/me/updates")
def get_updates():
    """The changes of what the caller goes to, runs or asked for, soonest first, one for each date of an event. `at` is the time of this answer. With the first one of a visit as `since`, what was seen in that visit is still there. The next visit is without it."""
    now = datetime.now(timezone.utc)
    since = request.args.get("since")
    is_new = Update.seen_at.is_(None)
    news = load_news(
        g.db,
        Update.user_id == me().id,
        Update.ready_at <= now,
        or_(is_new, Update.seen_at >= _time(since)) if since else is_new,
    )
    if is_site_admin():
        news += load_open_claims(g.db, me())
    return jsonify({"at": now.isoformat(), "updates": news_to_dicts(news)})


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
