"""The workshops and other events of the Student Academic Success Center.

https://www.cmu.edu/student-success/calendar.html shows this group of events.cmu.edu. Its iCal feed has no location, description or registration link.
"""

from datetime import date, datetime

import bs4
from sqlalchemy.orm import Session

from app.models.models import AgentRun, Event
from app.services.save_events import Listing, ensure_categories, identity, sync
from app.utils.date import DEFAULT_TZ, infer_semester_from_datetime
from scraper.sasc import sasc, text_lines
from scraper.web import fetch

FEED_URL = (
    "https://events.cmu.edu/live/json/events/group/Student%20Academic%20Success%20Center"
    "/response_fields/location,summary,custom_event_registration_url"
)
EVENT_URLS = "https://events.cmu.edu/student-success/"


def read(today: date) -> list[dict]:
    return parse(fetch(FEED_URL).json())


def parse(feed: dict) -> list[dict]:
    events = feed["data"]
    total = feed["meta"]["total_results"]
    if len(events) != total:
        raise RuntimeError(f"The feed has {len(events)} of {total} events")
    # A group that it does not know is an empty feed too.
    if not events:
        raise RuntimeError("There are no events in the feed")
    return [event for event in events if not event["is_canceled"]]


def save(db: Session, run: AgentRun, events: list[dict]) -> None:
    org_id = sasc(db)
    category_id = ensure_categories(db, {org_id}, "SASC Workshops")[org_id]
    sync(
        db,
        run,
        build(events, org_id, category_id),
        Event.source_url.startswith(EVENT_URLS),
        # An event without its own page has only what it says.
        (lambda event: (event.source_url, identity(event)), lambda e: e.source_url),
    )


def build(events: list[dict], org_id: int, category_id: int) -> list[Listing]:
    listings = {}
    for event in events:
        start = datetime.fromisoformat(event["date_iso"])
        location = _text(event["location"])
        if not location:
            location = "Virtual" if event["is_online"] else "See event page"
        description = _text(event["summary"])
        # Left out of the feed when the event has none.
        if register := event.get("custom_event_registration_url"):
            description = f"{description}\n\nRegister: {register}".strip()
        listing = Listing(
            {
                "org_id": org_id,
                "title": _text(event["title"]),
                "semester": infer_semester_from_datetime(start),
                "start_datetime": start,
                "end_datetime": datetime.fromisoformat(
                    event["date2_iso"] or event["date_iso"]
                ),
                "location": location,
                "is_all_day": bool(event["is_all_day"]),
                "event_timezone": DEFAULT_TZ.key,
                "category_id": category_id,
                "description": description or None,
                "event_type": "ACADEMIC",
                "source_url": event["url"],
            }
        )
        listings[identity(listing.event)] = listing
    return list(listings.values())


def _text(html: str | None) -> str:
    return "\n".join(text_lines(bs4.BeautifulSoup(html or "", "html.parser")))
