import logging
import re
import unicodedata
from datetime import datetime, time, timezone

from flask import Blueprint, g, jsonify, request
from sqlalchemy import and_, case, func, or_, text

from app.models.models import (
    CalendarSource,
    Course,
    Event,
    EventOccurrence,
    Organization,
)
from app.models.schedule_sections import SOC_SOURCE_URL
from app.utils.auth import public
from app.utils.date import DEFAULT_TZ

log = logging.getLogger(__name__)

search_bp = Blueprint("search", __name__)

PER_GROUP = 6
MAX_TERM_LENGTH = 100

# What imported events have in place of a location that is only for members.
PRIVATE_LOCATION = "See TartanConnect"

# Accents and apostrophes: "agape" finds "Agap\u00e9" and "mens" finds "Men's".
IGNORED = "[\u0300-\u036f'\u2019]"


def plain(*columns):
    """The text of the columns without what is IGNORED."""
    joined = func.normalize(func.concat_ws(" ", *columns), text("NFD"))
    return func.regexp_replace(joined, IGNORED, "", "g")


def to_patterns(term: str) -> list[str]:
    """A regular expression for each word of the term. That of a course number matches 15122, 15-122 and 15 122."""
    term = re.sub(IGNORED, "", unicodedata.normalize("NFD", term))
    term = re.sub(r"\b([0-9]{2})[- ]([0-9]{3})\b", r"\1\2", term)
    return [
        re.sub(r"^([0-9]{2})([0-9]{3})$", r"\1[- ]?\2", word)
        for word in re.findall(r"[^\W_]+", term)
    ]


def mentions(column, patterns: list[str]):
    """Whether every word of the term starts a word of the column: "art" is in "Fine Arts" but not in "Start"."""
    return and_(*(column.regexp_match(rf"\m{p}", flags="i") for p in patterns))


def closeness(name, patterns: list[str]):
    """Sorts names that have the term as whole words first, then those with longer words, each with those that start with it before the others."""
    phrase = r"\W+".join(patterns)
    return case(
        *(
            (name.regexp_match(pattern, flags="i"), rank)
            for rank, pattern in enumerate(
                (
                    rf"^\W*{phrase}\M",
                    rf"\m{phrase}\M",
                    rf"^\W*{phrase}",
                    rf"\m{phrase}",
                )
            )
        ),
        else_=4,
    )


def find_courses(db, term: str, patterns: list[str]):
    """By number, however it is written and also its first digits, or by the words of the title."""
    number = "".join(term.split()).replace("-", "")
    by_number = Course.course_number.startswith(number, autoescape=True)
    return (
        db.query(Course)
        .filter(
            or_(
                by_number,
                mentions(plain(Course.course_number, Course.course_name), patterns),
            )
        )
        .order_by(
            case((by_number, 0), else_=1),
            closeness(plain(Course.course_name), patterns),
            Course.course_number,
        )
        .limit(PER_GROUP)
        .all()
    )


def not_over(db, *columns):
    return (
        db.query(*columns)
        .select_from(EventOccurrence)
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, Event.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            EventOccurrence.end_datetime > datetime.now(timezone.utc),
            Event.source_url.is_distinct_from(SOC_SOURCE_URL),
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
        )
    )


def find_clubs(db, patterns: list[str]):
    """By name, then by topic, then by what they say about themselves."""
    name = plain(Organization.name)
    tags = func.array_to_string(Organization.tags, " ")
    clubs = (
        db.query(Organization.id, Organization.name, Organization.logo_url)
        .filter(
            func.coalesce(Organization.type, "").not_in(("COURSE", "PERSON")),
            mentions(
                plain(Organization.name, tags, Organization.description), patterns
            ),
        )
        .order_by(
            case(
                (mentions(name, patterns), 0),
                (mentions(plain(Organization.name, tags), patterns), 1),
                else_=2,
            ),
            closeness(name, patterns),
            Organization.name,
        )
        .limit(PER_GROUP)
        .all()
    )
    today = datetime.combine(datetime.now(DEFAULT_TZ), time(), DEFAULT_TZ)
    next_events = {
        event.org_id: event
        for event in not_over(
            db,
            Event.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            Event.event_timezone,
        )
        .filter(
            Event.org_id.in_([club.id for club in clubs]),
            # Not a sale that has been going on for weeks.
            EventOccurrence.start_datetime >= today,
        )
        .distinct(Event.org_id)
        .order_by(Event.org_id, EventOccurrence.start_datetime, EventOccurrence.id)
    }
    return [(club, next_events.get(club.id)) for club in clubs]


def find_events(db, patterns: list[str]):
    """The next date of each event: those with the term in the title, then in the host, then in the place or the topics."""
    found = (
        not_over(
            db,
            Event.id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.event_timezone,
            Event.org_id,
            Organization.name.label("org"),
            Organization.type.label("org_type"),
            Organization.logo_url,
        )
        .filter(
            mentions(
                plain(
                    EventOccurrence.title,
                    Organization.name,
                    func.nullif(EventOccurrence.location, PRIVATE_LOCATION),
                    Event.description,
                ),
                patterns,
            )
        )
        .distinct(Event.org_id, EventOccurrence.title)
        .order_by(
            Event.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.id,
        )
        .subquery()
    )
    return (
        db.query(found)
        .order_by(
            case(
                (mentions(plain(found.c.title), patterns), 0),
                (mentions(plain(found.c.title, found.c.org), patterns), 1),
                else_=2,
            ),
            found.c.start_datetime,
            found.c.id,
        )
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

    patterns = to_patterns(term)
    if not patterns:
        return jsonify({"courses": [], "clubs": [], "events": []})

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
                    for course in find_courses(db, term, patterns)
                ],
                "clubs": [
                    {
                        "id": club.id,
                        "name": club.name,
                        "logo": club.logo_url,
                        "next_event": times(event) if event else None,
                    }
                    for club, event in find_clubs(db, patterns)
                ],
                "events": [
                    {
                        "id": event.id,
                        **times(event),
                        "location": event.location,
                        "org_id": event.org_id,
                        "org": event.org,
                        "org_type": event.org_type,
                        "logo": event.logo_url,
                    }
                    for event in find_events(db, patterns)
                ],
            }
        )
    except Exception:
        log.exception("search failed")
        return jsonify({"error": "Internal server error"}), 500
