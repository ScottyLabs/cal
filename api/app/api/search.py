import re
from datetime import datetime, timezone

from flask import Blueprint, g, jsonify
from sqlalchemy import func

from app.api.campus import EVENTS
from app.api.request import the_same_for_all
from app.models.hosts import SECOND, second_of, with_second
from app.models.models import Event, EventOccurrence, Organization
from app.utils.auth import listed_for, public

search_bp = Blueprint("search", __name__)


def words_of(text: str | None) -> str:
    """Each word once, without addresses: enough to search in, and a third of the text."""
    plain = re.sub(r"\S+(?:://|@|www\.)\S+", " ", text or "").lower()
    return " ".join(sorted(set(re.findall(r"[^\W_]{3,}", plain.replace("'", "")))))


# Everything here is public elsewhere: the pages of clubs, and the list of events.
@search_bp.get("/search")
@public
@the_same_for_all(300, *EVENTS)
def search():
    """What the website searches in besides the names of courses: clubs and groups, and the next date of each event, soonest first, with the words of their descriptions. The search itself is in the browser, see utils/search.ts there."""
    db = g.db
    hosts = (
        db.query(Organization)
        .filter(func.coalesce(Organization.type, "").not_in(("COURSE", "PERSON")))
        .order_by(Organization.name)
    )
    found = (
        with_second(
            db.query(
                Event.id,
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.end_datetime,
                EventOccurrence.over_at.label("over_at"),
                EventOccurrence.is_all_day,
                EventOccurrence.location,
                Event.event_timezone,
                Event.place_in_text,
                Event.topics,
                Event.description,
                Event.org_id,
                Organization.name.label("org"),
                Organization.type.label("org_type"),
                Organization.logo_url,
                *SECOND,
            )
            .select_from(EventOccurrence)
            .join(Event, EventOccurrence.event_id == Event.id)
            .join(Organization, Event.org_id == Organization.id)
        )
        .filter(
            EventOccurrence.over_at > datetime.now(timezone.utc),
            ~Event.is_class,
            Event.is_switched_on,
            listed_for(),
        )
        .distinct(Event.org_id, EventOccurrence.title)
        .order_by(
            Event.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.id,
        )
        .all()
    )
    answer = jsonify(
        {
            "hosts": [
                {
                    "id": host.id,
                    "name": host.name,
                    "logo": host.logo_url,
                    "tags": host.tags or [],
                    "words": words_of(host.description),
                }
                for host in hosts
            ],
            "events": [
                {
                    "id": event.id,
                    "title": event.title,
                    "start_datetime": event.start_datetime.isoformat(),
                    "end_datetime": event.end_datetime.isoformat(),
                    "is_all_day": event.is_all_day,
                    "event_timezone": event.event_timezone,
                    "location": event.location,
                    "place_in_text": event.place_in_text,
                    "topics": event.topics or [],
                    "org_id": event.org_id,
                    "org": event.org,
                    "org_type": event.org_type,
                    "logo": event.logo_url,
                    "cohost": second_of(event),
                    "words": words_of(event.description),
                }
                for event in sorted(found, key=lambda e: (e.start_datetime, e.id))
            ],
        }
    )
    return answer, min((event.over_at for event in found), default=None)
