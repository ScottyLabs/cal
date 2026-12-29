"""Dates of events as a file that every calendar app can read."""

from collections.abc import Iterable
from datetime import timedelta, timezone
from zoneinfo import ZoneInfo

from icalendar import Calendar, Event

from app.models.models import EventOccurrence
from app.models.schedule_sections import for_other_calendars


def calendar_file(
    dates: Iterable[EventOccurrence], with_meetings: bool = True
) -> Calendar:
    """`with_meetings`: with the links of online meetings, which are only for those who go."""
    calendar = Calendar()
    # RFC 5545 asks for both. Outlook rejects files without them.
    calendar.add("prodid", "-//ScottyLabs//CMUCal//EN")
    calendar.add("version", "2.0")
    for date in dates:
        calendar.add_component(_to_ical(date, with_meetings))
    return calendar


def _to_ical(date: EventOccurrence, with_meeting: bool) -> Event:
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
    title, place, description = for_other_calendars(date.event, date, with_meeting)
    event.add("summary", title or "Untitled event")
    if place:
        event.add("location", place)
    if description:
        event.add("description", description)
    return event
