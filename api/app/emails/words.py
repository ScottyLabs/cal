"""How emails say when, where and with which link."""

import os
import re
from datetime import date, datetime, timedelta
from typing import NamedTuple
from urllib.parse import urlencode, urlsplit
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.models import (
    Cancellation,
    Event,
    EventOccurrence,
    Organization,
    Place,
)
from app.services.place_in_text import UNKNOWN
from app.utils.date import DEFAULT_TZ

# ---- When


def clock(at: datetime) -> str:
    """ "7 PM" or "7:30 PM"."""
    minutes = f":{at:%M}" if at.minute else ""
    return f"{at.hour % 12 or 12}{minutes} {at:%p}"


def long_day(at: date) -> str:
    """ "Friday, January 22"."""
    return f"{at:%A, %B} {at.day}"


def short_day(at: datetime) -> str:
    """ "Fri, Jan 22"."""
    return f"{at:%a, %b} {at.day}"


class When(NamedTuple):
    """On the clock of the event."""

    start: datetime
    end: datetime
    all_day: bool

    @property
    def hours(self) -> str:
        """ "7 - 9 PM", "11 AM - 1 PM" or "7 PM"."""
        if self.all_day:
            return "All day"
        start, end = clock(self.start), clock(self.end)
        if self.end <= self.start:
            return start + self.elsewhere
        if self.start.date() == self.end.date() and start[-2:] == end[-2:]:
            start = start[:-3]
        return f"{start} - {end}{self.elsewhere}"

    @property
    def elsewhere(self) -> str:
        """Whose clock it is, when that is not the one in Pittsburgh."""
        if self.start.utcoffset() == self.start.astimezone(DEFAULT_TZ).utcoffset():
            return ""
        city = str(self.start.tzinfo).split("/")[-1].replace("_", " ")
        return f" ({city} time)"

    def __str__(self) -> str:
        """ "Friday, January 22, 7 - 9 PM"."""
        last = self.end - timedelta(days=1) if self.all_day else self.end
        if last - self.start < timedelta(days=1):
            hours = "" if self.all_day else f", {self.hours}"
            return f"{long_day(self.start)}{hours}"
        first, last = (
            short_day(at) + ("" if self.all_day else f", {clock(at)}")
            for at in (self.start, last)
        )
        return f"{first} - {last}{'' if self.all_day else self.elsewhere}"


def when(date: EventOccurrence | Cancellation) -> When:
    event = date if isinstance(date, Cancellation) else date.event
    zone = ZoneInfo(event.event_timezone)
    return When(
        date.start_datetime.astimezone(zone),
        date.end_datetime.astimezone(zone),
        date.is_all_day,
    )


# ---- Where

# Pitt has buildings with the same names.
ELSEWHERE = re.compile(r"\bPitt\b|\bUniversity of\b")


def load_buildings(db: Session) -> list[Place]:
    """And the lawns."""
    return list(db.scalars(select(Place).where(Place.kind != "room")))


def building_of(location: str, buildings: list[Place]) -> Place | None:
    """The one that a location is in, if that is certain."""
    if ELSEWHERE.search(location):
        return None
    found = [
        place
        for place in buildings
        # Alone, two letters can be anything: "DH 1212", not "OH".
        if location.strip() == place.code
        or re.search(rf"\b{re.escape(place.code)}[ -](LL|[A-M])?\d", location)
        or (
            place.name
            and re.search(rf"\b{re.escape(place.name)}\b", location, re.IGNORECASE)
        )
    ]
    return found[0] if len(found) == 1 else None


def is_known(location: str) -> bool:
    return location.strip().lower() not in ("", "tba", "tbd")


def place_name(location: str, building: Place | None) -> str:
    """ "DH 1212, Doherty Hall"."""
    if not is_known(location):
        return "Location TBA"
    if building and building.name and building.name.lower() not in location.lower():
        return f"{location}, {building.name}"
    return location


# ---- Links


def _origin(setting: str, local: str) -> str:
    """Both are the addresses that signing in to Google comes back to, so they are right wherever this runs."""
    url = urlsplit(os.getenv(setting) or local)
    return f"{url.scheme}://{url.netloc}"


def web_url(path: str, **query: str) -> str:
    base = _origin("FRONTEND_REDIRECT_URI", "http://localhost:3000")
    return f"{base}{path}{'?' if query else ''}{urlencode(query)}"


def api_url(path: str) -> str:
    return f"{_origin('GOOGLE_REDIRECT_URI', 'http://localhost:8080')}/api{path}"


def event_path(event: Event) -> str:
    """Its page: "/events/47", or "/events/47-5f0c2a9b13de8a40" when only people with the link may see it."""
    return f"/events/{event.id}" + (f"-{event.key}" if event.key else "")


def event_url(date: EventOccurrence) -> str:
    day = when(date).start.date().isoformat()
    return web_url(event_path(date.event), day=day)


def poster_url(date: EventOccurrence) -> str:
    day = when(date).start.date().isoformat()
    return web_url(f"{event_path(date.event)}/poster", day=day, shape="tall")


def host_url(host: Organization) -> str:
    if host.type == "COURSE":
        return web_url(f"/courses/{host.name.split(' ')[0]}")
    return web_url(f"/clubs/{host.id}")


def manage_url(host: Organization) -> str:
    """Its page, with what its people can change open beside it."""
    return f"{host_url(host)}?open=manage-{host.id}"


def directions_url(building: Place) -> str:
    """To a door, because the way inside is only for people who are signed in to CMU Maps. Where it knows no way at all, Google Maps does."""
    if door := building.door:
        return f"https://cmumaps.com/{door}?src=user&dst={door}"
    query = {
        "api": "1",
        "travelmode": "walking",
        "destination": f"{building.latitude},{building.longitude}",
    }
    return f"https://www.google.com/maps/dir/?{urlencode(query)}"


def google_url(date: EventOccurrence) -> str:
    """Opens Google Calendar with the event filled in."""
    start, end, all_day = when(date)
    if all_day:
        first = start.date()
        last = max(end.date(), first + timedelta(days=1))
        dates = f"{first:%Y%m%d}/{last:%Y%m%d}"
    else:
        utc = ZoneInfo("UTC")
        dates = "/".join(f"{at.astimezone(utc):%Y%m%dT%H%M%SZ}" for at in (start, end))
    query = {
        "action": "TEMPLATE",
        "text": date.title,
        "dates": dates,
        "location": date.event.place_in_text or ""
        if UNKNOWN.fullmatch(date.location)
        else date.location,
        "details": event_url(date),
    }
    return f"https://calendar.google.com/calendar/render?{urlencode(query)}"
