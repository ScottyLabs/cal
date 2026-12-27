"""What anyone can look through: courses, clubs and what is on."""

from datetime import datetime, time, timedelta, timezone
from itertools import groupby
from typing import Any
from zoneinfo import ZoneInfo

from flask import Blueprint, abort, g, jsonify
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import selectinload

from app.api.request import for_a_while
from app.models.claim import host_standing, managed_org_ids
from app.models.going import how_events_repeat
from app.models.models import (
    AcademicDate,
    CalendarSource,
    Course,
    Event,
    EventOccurrence,
    Organization,
    RecurrenceRule,
)
from app.models.picture import picture_path
from app.models.schedule_sections import (
    DAYS,
    SOC_SOURCE_URL,
    current_semester,
    group_sections,
    is_current,
)
from app.models.series import weekly_hours
from app.utils.about import first_sentence
from app.utils.auth import current_user, public
from app.utils.date import DEFAULT_TZ

campus_bp = Blueprint("campus", __name__)

WEEKS_AHEAD = 6
# This many events make a week worth showing.
FULL_WEEK = 10
EVENTS_PER_DAY = 6
# More than a screen has room for, since it picks from them.
NEXT_EVENTS = 80
# Enough to see that hours are weekly in the last week of a semester.
RECENT_HELP = timedelta(weeks=5)


def switched_on():
    """Not from a linked calendar that was switched off."""
    return or_(Event.calendar_source_id.is_(None), CalendarSource.active)


@campus_bp.get("/events/campus")
@public
def campus_week():
    """
    Seven days of club and campus events for people who are not signed in, as {"start": "YYYY-MM-DD", "events": [...]}.

    The days start today, or some weeks later when the coming ones are quiet, as in a break. A day has at most EVENTS_PER_DAY events.
    """
    now = datetime.now(timezone.utc)
    today = now.astimezone(DEFAULT_TZ).date()
    midnight = datetime.combine(today, time(), DEFAULT_TZ)
    occurrences = (
        g.db.query(
            Event.id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.event_timezone,
            Event.poster,
            Event.picture,
            Organization.id.label("org_id"),
            Organization.name.label("org"),
            Organization.type.label("org_type"),
            Organization.logo_url,
        )
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, EventOccurrence.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            Organization.type.in_(("CLUB", "GROUP")),
            switched_on(),
            EventOccurrence.end_datetime > now,
            EventOccurrence.start_datetime >= midnight,
            EventOccurrence.start_datetime < midnight + timedelta(weeks=WEEKS_AHEAD),
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        .all()
    )

    days = [[] for _ in range(7 * WEEKS_AHEAD)]
    for o in occurrences:
        day = days[(o.start_datetime.astimezone(DEFAULT_TZ).date() - today).days]
        if len(day) < EVENTS_PER_DAY:
            day.append(o)
    weeks = [sum(days[i : i + 7], []) for i in range(0, len(days), 7)]
    shown = next((w for w in weeks if len(w) >= FULL_WEEK), max(weeks, key=len))

    return for_a_while(
        jsonify(
            {
                "start": (today + timedelta(weeks=weeks.index(shown))).isoformat(),
                "events": [
                    {
                        "id": o.id,
                        "title": o.title,
                        "start_datetime": o.start_datetime.isoformat(),
                        "end_datetime": o.end_datetime.isoformat(),
                        "is_all_day": o.is_all_day,
                        "event_timezone": o.event_timezone,
                        "location": o.location,
                        "org_id": o.org_id,
                        "org": o.org,
                        "org_type": o.org_type,
                        "logo": o.logo_url,
                        "poster": o.poster,
                        "picture": picture_path(o.id, o.picture),
                    }
                    for o in shown
                ],
            }
        ),
        600,
    )


@campus_bp.get("/events/next")
@public
def next_events():
    """What is on now and next on campus, for a screen in a hallway: club and campus events, office hours and tutoring, soonest first. Nothing that a student holds under their own name, because nobody looks at that first."""
    now = datetime.now(timezone.utc)
    occurrences = (
        g.db.query(
            Event.id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.location,
            Organization.name.label("org"),
            Organization.type.label("org_type"),
        )
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, EventOccurrence.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            Organization.type.in_(("CLUB", "GROUP", "COURSE", "DEPARTMENT")),
            Event.source_url.is_distinct_from(SOC_SOURCE_URL),
            switched_on(),
            ~EventOccurrence.is_all_day,
            EventOccurrence.end_datetime > now,
            # What has been on for days is not worth walking to now.
            EventOccurrence.start_datetime > now - timedelta(hours=12),
            EventOccurrence.start_datetime < now + timedelta(days=7),
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        .limit(NEXT_EVENTS)
    )
    return for_a_while(
        jsonify(
            [
                {
                    "id": o.id,
                    "title": o.title,
                    "start": o.start_datetime.isoformat(),
                    "end": o.end_datetime.isoformat(),
                    "location": o.location,
                    "host": o.org,
                    "is_help": o.org_type in ("COURSE", "DEPARTMENT"),
                }
                for o in occurrences
            ]
        ),
        60,
    )


@campus_bp.get("/academic-dates")
@public
def academic_dates():
    """What the university says about single days, from half a year ago on: breaks, deadlines, finals."""
    since = datetime.now(DEFAULT_TZ).date() - timedelta(days=180)
    dates = g.db.query(AcademicDate).filter(AcademicDate.day >= since)
    return for_a_while(
        jsonify(
            [
                {"day": d.day.isoformat(), "name": d.name, "note": d.note}
                for d in dates.order_by(AcademicDate.day, AcademicDate.name)
            ]
        ),
        3600,
    )


@campus_bp.get("/counts")
@public
def counts():
    """How many courses and clubs there are to look through"""
    db = g.db
    courses = (
        db.query(func.count(Event.org_id.distinct()))
        .filter(
            Event.source_url == SOC_SOURCE_URL, Event.semester == current_semester(db)
        )
        .scalar()
    )
    clubs = db.query(Organization).filter(Organization.type == "CLUB").count()
    return for_a_while(jsonify({"courses": courses, "clubs": clubs}), 600)


@campus_bp.get("/clubs")
@public
def clubs():
    """Every club with what it is and its next event: first those with something scheduled, soonest first, then by name those that met in the last year, then the rest"""
    db = g.db
    now = datetime.now(timezone.utc)
    today = datetime.combine(now.astimezone(DEFAULT_TZ), time(), DEFAULT_TZ)
    rows = (
        db.query(
            EventOccurrence.event_id,
            EventOccurrence.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.event_timezone,
            Event.guest_list,
            RecurrenceRule.frequency,
            RecurrenceRule.interval,
        )
        .join(EventOccurrence.event)
        .join(Organization, EventOccurrence.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .outerjoin(RecurrenceRule, RecurrenceRule.event_id == Event.id)
        .filter(
            Organization.type == "CLUB",
            switched_on(),
            # On now counts, but not something that has been going on for weeks.
            EventOccurrence.start_datetime >= today,
            EventOccurrence.end_datetime >= now,
        )
        .order_by(
            EventOccurrence.org_id, EventOccurrence.start_datetime, EventOccurrence.id
        )
        .distinct(EventOccurrence.org_id)
        .all()
    )
    repeats = how_events_repeat(db, rows)
    next_events = {
        row.org_id: {
            "title": row.title,
            "start_datetime": row.start_datetime.isoformat(),
            "is_all_day": row.is_all_day,
            "event_timezone": row.event_timezone,
            "location": row.location,
            "repeats": repeats.get(row.event_id),
        }
        for row in rows
    }
    found: list[dict[str, Any]] = [
        {
            "id": club.id,
            "name": club.name,
            "logo": club.logo_url,
            "tags": club.tags or [],
            "about": first_sentence(club.description),
            "managed": club.managed,
            "next": next_events.get(club.id),
        }
        for club in db.query(
            Organization.id,
            Organization.name,
            Organization.logo_url,
            Organization.tags,
            Organization.description,
            Organization.id.in_(managed_org_ids()).label("managed"),
        ).filter(Organization.type == "CLUB")
    ]
    last_met = dict(
        db.query(EventOccurrence.org_id, func.max(EventOccurrence.start_datetime))
        .filter(EventOccurrence.start_datetime < now)
        .group_by(EventOccurrence.org_id)
        .tuples()
    )

    def order(club: dict[str, Any]) -> tuple:
        if club["next"]:
            return (0, club["next"]["start_datetime"], club["name"].casefold())
        met = last_met.get(club["id"])
        # Those that met this year come before those that may be gone.
        is_active = met is not None and met > now - timedelta(days=365)
        return (1 if is_active else 2, "", club["name"].casefold())

    found.sort(key=order)
    return jsonify(found)


def _week_of(meeting) -> tuple[str, int, int]:
    """("135", 600, 650) is Monday, Wednesday and Friday from 10:00 to 10:50 on the clock of its campus."""
    tz = ZoneInfo(meeting.event_timezone)
    start, end = (
        at.astimezone(tz) for at in (meeting.start_datetime, meeting.end_datetime)
    )
    days = sorted(DAYS.index(day) for day in meeting.by_day or [])
    return (
        "".join(map(str, days)),
        start.hour * 60 + start.minute,
        end.hour * 60 + end.minute,
    )


@campus_bp.get("/courses")
@public
def courses():
    """Every course of the semester that is on or comes next, with the week of each section. Lists instead of objects, because there are thousands:

    [org id, number, name, [[index in `campuses`, 1 for a lecture, [[days, start, end]]]]]
    """
    db = g.db
    semester = current_semester(db)
    rows = (
        db.query(
            Course.org_id,
            Course.course_number,
            Course.course_name,
            Event.title,
            Event.semester,
            Event.location,
            Event.event_timezone,
            Event.start_datetime,
            Event.end_datetime,
            RecurrenceRule.by_day,
        )
        .join(Event, Event.org_id == Course.org_id)
        .outerjoin(Event.recurrence_rules)
        .filter(Event.source_url == SOC_SOURCE_URL, Event.semester == semester)
        .order_by(Course.course_number, Event.start_datetime, Event.id)
    )
    campuses = {}
    found = []
    for (org_id, number, name), events in groupby(rows, key=lambda row: row[:3]):
        [sections] = group_sections(events).values()
        found.append(
            (
                org_id,
                f"{number[:2]}-{number[2:]}",
                name,
                [
                    (
                        campuses.setdefault(section.location, len(campuses)),
                        int(section.is_lecture),
                        [_week_of(meeting) for meeting in section.events],
                    )
                    for section in sections
                ],
            )
        )
    return for_a_while(
        jsonify({"semester": semester, "campuses": list(campuses), "courses": found}),
        600,
    )


@campus_bp.get("/courses/names")
@public
def course_names():
    """Every course there ever was, for finding one by its number or title."""
    rows = g.db.query(Organization.id, Organization.name).filter(
        Organization.type == "COURSE"
    )
    return for_a_while(jsonify([{"id": id, "name": name} for id, name in rows]), 600)


def _find_help(db, course: Course) -> list[dict]:
    """Office hours of the course, and tutoring for it by an academic center, in a normal week."""
    now = datetime.now(timezone.utc)
    number = course.course_number
    rows = (
        db.query(
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.event_timezone,
        )
        .join(EventOccurrence.event)
        .join(Organization, EventOccurrence.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            # Without this, every date on campus is read.
            EventOccurrence.org_id.in_(
                select(Organization.id).where(
                    or_(
                        Organization.id == course.org_id,
                        Organization.type == "DEPARTMENT",
                    )
                )
            ),
            or_(
                and_(
                    EventOccurrence.org_id == course.org_id,
                    Event.source_url.is_distinct_from(SOC_SOURCE_URL),
                ),
                and_(
                    Organization.type == "DEPARTMENT",
                    EventOccurrence.title.regexp_match(
                        rf"\y{number[:2]}-?{number[2:]}\y"
                    ),
                ),
            ),
            switched_on(),
            EventOccurrence.is_all_day.is_(False),
            EventOccurrence.start_datetime >= now - RECENT_HELP,
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    )
    return weekly_hours(rows, now)


@campus_bp.get("/courses/<number>")
@public
def course(number: str):
    """A course, its sections in every semester that has not ended, and when there is help in a normal week. Rooms only for people who are signed in."""
    db = g.db
    with_rooms = current_user() is not None
    number = number.replace("-", "")
    course = db.query(Course).filter(Course.course_number == number).first()
    if not course:
        abort(404, "Course not found")

    events = (
        db.query(Event)
        .filter(Event.org_id == course.org_id, Event.source_url == SOC_SOURCE_URL)
        .options(selectinload(Event.recurrence_rules))
        .order_by(Event.start_datetime, Event.id)
        .all()
    )
    terms = group_sections(events, course.untimed)
    current = {
        semester: sections
        for semester, sections in terms.items()
        if is_current(sections)
    }
    return jsonify(
        {
            "org_id": course.org_id,
            "number": f"{number[:2]}-{number[2:]}",
            "name": course.course_name,
            "website": course.org.website,
            **host_standing(
                db, course.org_id, "Schedule of Classes" if events else None
            ),
            "last_offered": None if current else next(reversed(terms), None),
            "terms": [
                {
                    "semester": semester,
                    "sections": [s.to_dict(with_rooms) for s in sections],
                }
                for semester, sections in current.items()
            ],
            "help": _find_help(db, course),
        }
    )
