"""A schedule for other calendar apps, which ask for it again every few hours."""

from datetime import datetime, timedelta, timezone

from flask import Blueprint, abort, g

from app.models.going import going_occurrences, schedule_going
from app.models.models import Schedule
from app.models.schedule import WITH_HOSTS
from app.services.calendar_file import calendar_file
from app.utils.auth import public

feeds_bp = Blueprint("feeds", __name__)

# What is over stays for a while.
KEEP = timedelta(days=90)
REFRESH = timedelta(hours=4)


@feeds_bp.get("/feeds/<token>.ics")
@public
def get_feed(token: str):
    """What the student goes to. An app cannot sign in, so knowing the token is enough."""
    db = g.db
    schedule = (
        db.query(Schedule).options(WITH_HOSTS).filter_by(feed_token=token).first()
    )
    if not schedule:
        abort(404, "This calendar link was turned off")
    since = datetime.now(timezone.utc) - KEEP
    dates = going_occurrences(db, schedule_going(db, schedule), since)
    calendar = calendar_file(dates)
    calendar.add("x-wr-calname", "CMU Cal")
    calendar.add("refresh-interval", REFRESH, parameters={"VALUE": "DURATION"})
    # For Outlook, which has its own name for it.
    calendar.add("x-published-ttl", "PT4H")
    return calendar.to_ical(), {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="cmucal.ics"',
        "Cache-Control": "private, max-age=900",
    }
