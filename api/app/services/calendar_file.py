"""Events in other calendars: what they say there, and dates of them as a file that every calendar app can read."""

import re
from collections.abc import Iterable
from datetime import timedelta, timezone
from zoneinfo import ZoneInfo

from icalendar import Calendar, Event

from app.emails.words import event_path, event_url, host_url, web_url
from app.models.hosts import host_names
from app.models.models import Event as CalEvent
from app.models.models import EventOccurrence
from app.models.schedule_sections import section_of
from app.services.place_in_text import UNKNOWN


def for_other_calendars(
    event: CalEvent, shown: CalEvent | EventOccurrence, with_meeting: bool = True
) -> tuple[str, str | None, str]:
    """The title, place and description where nothing else says whose it is, or that it is a class. `shown` has them: the event, or one date of it. Only for those who may open its page, because the address can have a key."""
    place = event.room or shown.location
    if not event.is_class:
        link, text = event.signup_link, shown.description or ""
        lines = [
            text,
            f"Sign up: {link}" if link and link not in text else None,
            event.meeting_url if with_meeting else None,
            f"Hosted by {host_names(event)}\n{_page(event, shown)}",
        ]
        known = None if UNKNOWN.fullmatch(place) else place
        return shown.title, known, "\n\n".join(filter(None, lines))
    # "Pittsburgh, Pennsylvania" is only the campus. A room has a number.
    if not event.room and not re.search(r"\d", place):
        place = None
    # "Principles of Imperative Computation :: 15122 Lec 2"
    name = (shown.description or "").partition(" :: ")[0]
    title = f"{shown.title[:2]}-{shown.title[2:5]} {section_of(shown.title)}"
    return title, place, "\n".join(filter(None, [name, host_url(event.org)]))


def _page(event: CalEvent, shown: CalEvent | EventOccurrence) -> str:
    if event.org.type == "COURSE":
        return host_url(event.org)
    # What happens once keeps its address when it moves to another day.
    if isinstance(shown, EventOccurrence) and event.recurrence_rules:
        return event_url(shown)
    return web_url(event_path(event))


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
    start, end = (
        at.astimezone(timezone.utc) for at in (date.start_datetime, date.end_datetime)
    )
    first = (date.moved_from or start).astimezone(timezone.utc)
    event.add("uid", f"{date.event_id}-{first:%Y%m%dT%H%M}@cal.scottylabs.org")
    event.add("dtstamp", date.event_saved_at)
    if date.is_all_day:
        # On its own clock, or the day can be another one. The end is the day after the last one.
        zone = ZoneInfo(date.event.event_timezone)
        day = start.astimezone(zone).date()
        event.add("dtstart", day)
        event.add("dtend", max(end.astimezone(zone).date(), day + timedelta(days=1)))
    else:
        event.add("dtstart", start)
        # Without an end it only has a start.
        if end > start:
            event.add("dtend", end)
    title, place, description = for_other_calendars(date.event, date, with_meeting)
    event.add("summary", title or "Untitled event")
    if place:
        event.add("location", place)
    event.add("description", description)
    return event
