"""The public calendars of single parts of the university, as they publish them in the iCal format."""

import logging
import re
from datetime import date
from typing import NamedTuple

from sqlalchemy.orm import Session

from app.models.models import AgentRun, Event
from app.services import ical
from app.services.save_events import Listing, ensure_categories, identity, sync
from app.utils.date import infer_semester_from_datetime
from scraper import university
from scraper.rank import ART, COMPUTER_SCIENCE, LIBRARIES, rank
from scraper.text import is_event, refuse_many, tidy_place
from scraper.web import fetch

log = logging.getLogger(__name__)


class Calendar(NamedTuple):
    feed: str
    # In rank.py
    site: str
    host: str
    website: str
    topics: tuple[str, ...] = ()


CALENDARS = {
    "libraries": Calendar(
        "https://cmu.libcal.com/ical_subscribe.php?src=p&cid=7168",
        LIBRARIES,
        "University Libraries",
        "https://www.library.cmu.edu",
    ),
    "school-of-art": Calendar(
        "https://art.cmu.edu/events/?ical=1",
        ART,
        "School of Art",
        "https://art.cmu.edu",
        ("Art",),
    ),
    "computer-science": Calendar(
        "https://www.cs.cmu.edu/calendar/export.ics",
        COMPUTER_SCIENCE,
        "School of Computer Science",
        "https://www.cs.cmu.edu",
    ),
}
# Computer Science writes "APPLICATION DEADLINE: January 31" as the place of a deadline, and "By Invitation Only" as that of a company visit.
_NOT_HERE = re.compile(
    r"deadline|\bapplications?\b|\bby invitation\b|\bqatar\b|university campus|institute of technology",
    re.IGNORECASE,
)


def read(name: str, today: date) -> ical.Feed:
    return parse(fetch(CALENDARS[name].feed).content.decode())


def parse(text: str) -> ical.Feed:
    """Without what is no event."""
    feed = ical.read(text)
    odd = len(feed.unreadable)
    refuse_many(odd, odd + len(feed.entries), "events of the calendar")
    if feed.unreadable:
        log.error("Could not read %s events of the calendar", odd)
    if not feed.entries:
        raise RuntimeError("The calendar has no events")
    entries = []
    for entry in feed.entries:
        fields = entry.fields
        # Without a place it is a note to the reader, like a month of prizes.
        if not entry.is_canceled and (
            not fields["location"]
            or _NOT_HERE.search(fields["location"])
            or not is_event(
                fields["title"], fields["start_datetime"], fields["end_datetime"]
            )
        ):
            continue
        entries.append(entry)
    return feed._replace(entries=entries)


def _uid(uid: str) -> str:
    """The one of an event of Art ends with its time."""
    return re.sub(r"-\d{10}-\d{10}@", "@", uid)


def save(name: str, db: Session, run: AgentRun, feed: ical.Feed) -> None:
    calendar = CALENDARS[name]
    odd = set(map(_uid, feed.unreadable))
    [org_id] = university.ensure_hosts(db, {calendar.host: calendar.website}).values()
    [category_id] = ensure_categories(db, {org_id}, "University Events").values()
    sync(
        db,
        run,
        [
            Listing(
                {
                    **entry.fields,
                    "location": tidy_place(entry.fields["location"]),
                    "topics": list(calendar.topics),
                    "org_id": org_id,
                    "category_id": category_id,
                    "ical_uid": _uid(entry.uid),
                    "source_url": entry.url,
                    "semester": infer_semester_from_datetime(
                        entry.fields["start_datetime"]
                    ),
                },
                entry.repeats,
                entry.is_canceled,
                entry.canceled,
            )
            for entry in feed.entries
        ],
        Event.source_url.startswith(calendar.site),
        (
            lambda event: event.ical_uid,
            identity,
            lambda event: (event.source_url, event.start_datetime),
        ),
        unsure=lambda row: row.ical_uid in odd,
        rank=rank(calendar.site),
    )
