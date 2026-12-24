import logging
from datetime import datetime, timezone

from flask import Blueprint, g, jsonify, request
from sqlalchemy import and_, case, false, literal, or_

from app.api.events import SOC_SOURCE_URL, event_mentions
from app.models.models import (
    CalendarSource,
    Course,
    Event,
    EventOccurrence,
    Organization,
)
from app.utils.auth import public

log = logging.getLogger(__name__)

search_bp = Blueprint("search", __name__)

PER_GROUP = 4
MAX_TERM_LENGTH = 100


def closeness(name, term: str):
    """Sorts names that start with the term first, then those where a later word does."""
    return case(
        (name.istartswith(term, autoescape=True), 0),
        ((literal(" ") + name).icontains(f" {term}", autoescape=True), 1),
        else_=2,
    )


def find_courses(db, term: str):
    """By number, however it is written (15-122, 15122, 15 1), or by the words of the title."""
    number = "".join(term.split()).replace("-", "")
    by_number = (
        Course.course_number.startswith(number, autoescape=True) if number else false()
    )
    by_title = and_(
        *(Course.course_name.icontains(word, autoescape=True) for word in term.split())
    )
    return (
        db.query(Course)
        .filter(or_(by_number, by_title))
        .order_by(
            case((by_number, 0), else_=1),
            closeness(Course.course_name, term),
            Course.course_number,
        )
        .limit(PER_GROUP)
        .all()
    )


def upcoming(db, *columns):
    return (
        db.query(*columns)
        .select_from(EventOccurrence)
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, Event.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            EventOccurrence.start_datetime >= datetime.now(timezone.utc),
            Event.source_url.is_distinct_from(SOC_SOURCE_URL),
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
        )
    )


def find_clubs(db, term: str):
    clubs = (
        db.query(Organization.id, Organization.name)
        .filter(
            Organization.type.is_distinct_from("COURSE"),
            *(
                Organization.name.icontains(word, autoescape=True)
                for word in term.split()
            ),
        )
        .order_by(closeness(Organization.name, term), Organization.name)
        .limit(PER_GROUP)
        .all()
    )
    next_events = {
        event.org_id: event
        for event in upcoming(
            db,
            Event.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            Event.event_timezone,
        )
        .filter(Event.org_id.in_([club.id for club in clubs]))
        .distinct(Event.org_id)
        .order_by(Event.org_id, EventOccurrence.start_datetime, EventOccurrence.id)
    }
    return [(club, next_events.get(club.id)) for club in clubs]


def find_events(db, term: str):
    """The next occurrence of each event, as Explore lists them, but the best match first."""
    found = (
        upcoming(
            db,
            Event.id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.event_timezone,
            Event.event_type,
            Event.category_id,
            EventOccurrence.source_url,
            Event.org_id,
            Organization.name.label("org"),
            Organization.type.label("org_type"),
        )
        .filter(event_mentions(term))
        .distinct(Event.org_id, EventOccurrence.title)
        .order_by(
            Event.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.id,
        )
        .subquery()
    )
    by_title = closeness(found.c.title, term)
    named = or_(
        found.c.title.icontains(term, autoescape=True),
        found.c.org.icontains(term, autoescape=True),
    )
    return (
        db.query(found)
        .order_by(case((named, by_title), else_=3), found.c.start_datetime, found.c.id)
        .limit(PER_GROUP)
        .all()
    )


def times(event):
    return {
        "title": event.title,
        "start_datetime": event.start_datetime.isoformat(),
        "end_datetime": event.end_datetime.isoformat(),
        "is_all_day": event.is_all_day,
        "event_timezone": event.event_timezone,
    }


# Everything found here is public elsewhere: course and club pages, and the event list.
@search_bp.route("/", methods=["GET"])
@public
def search():
    """The few courses, clubs and coming events that match `term` best."""
    term = " ".join(request.args.get("term", "").split())
    if not term or len(term) > MAX_TERM_LENGTH:
        return jsonify({"error": f"term is 1 to {MAX_TERM_LENGTH} characters"}), 400

    db = g.db
    try:
        return jsonify(
            {
                "courses": [
                    {
                        "id": course.org_id,
                        "number": f"{course.course_number[:2]}-{course.course_number[2:]}",
                        "name": course.course_name,
                    }
                    for course in find_courses(db, term)
                ],
                "clubs": [
                    {
                        "id": club.id,
                        "name": club.name,
                        "next_event": times(event) if event else None,
                    }
                    for club, event in find_clubs(db, term)
                ],
                "events": [
                    {
                        "id": event.id,
                        **times(event),
                        "location": event.location,
                        "org_id": event.org_id,
                        "org": event.org,
                        "org_type": event.org_type,
                        "category_id": event.category_id,
                        "event_type": event.event_type,
                        "source_url": event.source_url,
                    }
                    for event in find_events(db, term)
                ],
            }
        )
    except Exception:
        log.exception("search failed")
        return jsonify({"error": "Internal server error"}), 500
