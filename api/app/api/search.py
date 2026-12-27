import logging
import re
import unicodedata
from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify, request
from sqlalchemy import and_, case, func, or_, select, text

from app.models.hosts import Second, with_second
from app.models.models import (
    CalendarSource,
    Course,
    Event,
    EventOccurrence,
    Organization,
)
from app.models.schedule_sections import IS_CLASS
from app.utils.auth import listed_for, public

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


# "Physics 1" is called "Physics I".
NUMERALS = {"1": "I", "2": "II", "3": "III", "4": "IV"}
NUMERALS |= {roman: digit for digit, roman in NUMERALS.items()}


def to_patterns(term: str) -> list[str]:
    """A regular expression for each word of the term. That of a course number matches 15122, 15-122 and 15 122."""
    term = re.sub(IGNORED, "", unicodedata.normalize("NFD", term))
    term = re.sub(r"\b([0-9]{2})[- ]([0-9]{3})\b", r"\1\2", term)
    return [
        rf"(?:{word}|{same})\M"
        if (same := NUMERALS.get(word.upper()))
        else re.sub(r"^([0-9]{2})([0-9]{3})$", r"\1[- ]?\2", word)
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
    """By number, however it is written and also its first digits or its last three, or by the words of the title."""
    number = "".join(term.split()).replace("-", "")
    by_number = Course.course_number.startswith(number, autoescape=True)
    # "122" is 15-122 to most, and 21-122 before a course with one section.
    by_end = and_(
        func.length(number) == 3, Course.course_number.endswith(number, autoescape=True)
    )
    sections = (
        select(func.count())
        .where(Event.org_id == Course.org_id)
        .correlate(Course)
        .scalar_subquery()
    )
    return (
        db.query(Course)
        .filter(
            or_(
                by_number,
                by_end,
                mentions(plain(Course.course_number, Course.course_name), patterns),
            )
        )
        .order_by(
            case((by_end, 0), (by_number, 1), else_=2),
            case((by_end, -sections)),
            closeness(plain(Course.course_name), patterns),
            Course.course_number,
        )
        .limit(PER_GROUP)
        .all()
    )


def not_over(db, *columns):
    return with_second(
        db.query(*columns)
        .select_from(EventOccurrence)
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, Event.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
    ).filter(
        EventOccurrence.end_datetime > datetime.now(timezone.utc),
        ~IS_CLASS,
        or_(Event.calendar_source_id.is_(None), CalendarSource.active),
        listed_for(),
    )


def find_clubs(db, patterns: list[str]):
    """By name, then by topic, then by what they say about themselves."""
    name = plain(Organization.name)
    tags = func.array_to_string(Organization.tags, " ")
    return (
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
            Second.name.label("second"),
        )
        .filter(
            mentions(
                plain(
                    EventOccurrence.title,
                    Organization.name,
                    Second.name,
                    func.nullif(EventOccurrence.location, PRIVATE_LOCATION),
                    Event.place_in_text,
                    func.array_to_string(Event.topics, " "),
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
                (
                    mentions(
                        plain(found.c.title, found.c.org, found.c.second), patterns
                    ),
                    1,
                ),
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
@search_bp.get("/search")
@public
def search():
    """The few courses, clubs and coming events that match `term` best."""
    term = " ".join(request.args.get("term", "").split())
    if not term or len(term) > MAX_TERM_LENGTH:
        abort(400, f"term is 1 to {MAX_TERM_LENGTH} characters")

    patterns = to_patterns(term)
    if not patterns:
        return jsonify({"courses": [], "clubs": [], "events": []})

    db = g.db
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
                {"id": club.id, "name": club.name, "logo": club.logo_url}
                for club in find_clubs(db, patterns)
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
