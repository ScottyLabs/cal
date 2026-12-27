"""A schedule for other calendar apps, which ask for it again every few hours."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, abort, g
from icalendar import Calendar, Event

from app.models.going import going_occurrences, schedule_going
from app.models.models import EventOccurrence, Schedule
from app.models.schedule_sections import for_other_calendars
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
    schedule = db.query(Schedule).filter_by(feed_token=token).first()
    if not schedule:
        abort(404, "This calendar link was turned off")
    calendar = Calendar()
    # RFC 5545 asks for both. Outlook rejects files without them.
    calendar.add("prodid", "-//ScottyLabs//CMUCal//EN")
    calendar.add("version", "2.0")
    calendar.add("x-wr-calname", f"CMU Cal, {schedule.name}")
    calendar.add("refresh-interval", REFRESH, parameters={"VALUE": "DURATION"})
    # For Outlook, which has its own name for it.
    calendar.add("x-published-ttl", "PT4H")
    since = datetime.now(timezone.utc) - KEEP
    for date in going_occurrences(db, schedule_going(db, schedule)):
        if date.end_datetime > since:
            calendar.add_component(_to_ical(date))
    return calendar.to_ical(), {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="cmucal.ics"',
        "Cache-Control": "private, max-age=900",
    }


def _to_ical(date: EventOccurrence) -> Event:
    event = Event()
    # The same each time, so that an app sees a change and not another event.
    start = date.start_datetime.astimezone(timezone.utc)
    event.add("uid", f"{date.event_id}-{start:%Y%m%dT%H%M}@cal.scottylabs.org")
    event.add("dtstamp", date.event_saved_at)
    if date.is_all_day:
        # On its own clock, or the day can be another one. The end is the day after the last one.
        zone = ZoneInfo(date.event.event_timezone)
        first = date.start_datetime.astimezone(zone).date()
        end = date.end_datetime.astimezone(zone).date()
        event.add("dtstart", first)
        event.add("dtend", max(end, first + timedelta(days=1)))
    else:
        event.add("dtstart", start)
        event.add("dtend", date.end_datetime.astimezone(timezone.utc))
    title, place, description = for_other_calendars(date.event, date)
    event.add("summary", title or "Untitled event")
    if place:
        event.add("location", place)
    if description:
        event.add("description", description)
    return event
