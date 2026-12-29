"""What anyone can look through: courses, clubs and what is on."""

import re
from collections import Counter
from collections.abc import Iterable
from datetime import datetime, time, timedelta, timezone
from itertools import groupby
from zoneinfo import ZoneInfo

from flask import Blueprint, abort, g, jsonify
from sqlalchemy import Text, and_, cast, func, or_, select
from sqlalchemy.orm import contains_eager, defer, joinedload

from app.api.request import the_same_for_all, written
from app.models.claim import host_standing, managed_org_ids
from app.models.days_off import is_off
from app.models.going import crowds, how_events_repeat
from app.models.hosts import HELD, SECOND, held_by, one_is, second_of, with_second
from app.models.models import (
    AcademicDate,
    Admin,
    AgentRun,
    Course,
    Event,
    EventHost,
    EventOccurrence,
    Organization,
    RecurrenceRule,
)
from app.models.picture import picture_path, poster_of
from app.models.schedule_sections import (
    ALL_KINDS,
    DAYS,
    class_events,
    current_semester,
    exam_sections,
    group_sections,
    is_current,
    split_exams,
)
from app.models.series import weekly_hours
from app.utils.about import first_sentence
from app.utils.auth import current_user, listed_for, public
from app.utils.date import DEFAULT_TZ

campus_bp = Blueprint("campus", __name__)

WEEKS_AHEAD = 6
# This many events make a week worth showing.
FULL_WEEK = 10
EVENTS_PER_DAY = 6
EVENING = 17
# More than a screen has room for, since it picks from them.
NEXT_EVENTS = 80
# Enough to see that hours are weekly in the last week of a semester.
RECENT_HELP = timedelta(weeks=5)

CROWDS_FOR = timedelta(minutes=5)

# What the_same_for_all() asks for. Nobody writes to these tables by going to something.
EVENTS = (written(Event, EventOccurrence, EventHost, RecurrenceRule, Organization),)
# Only the scraper writes classes, once a day. A site admin can delete a course.
CLASSES = (
    select(func.max(AgentRun.finished_at))
    .where(AgentRun.agent_version == "classes")
    .scalar_subquery(),
    select(func.count()).select_from(Course).scalar_subquery(),
)
MANAGED = (
    managed_org_ids()
    .with_only_columns(
        func.md5(func.string_agg(cast(Admin.org_id, Text).distinct(), ","))
    )
    .scalar_subquery()
)


def _over(ends: Iterable[datetime]) -> datetime:
    """When the first of these is over, or else the day."""
    midnight = datetime.combine(
        datetime.now(DEFAULT_TZ).date() + timedelta(days=1), time(), DEFAULT_TZ
    )
    return min([midnight, *ends])


def _mix(day: list) -> list:
    """The EVENTS_PER_DAY that say most of what a day has, in order of time: one of each host before a second one, clubs before others, and evenings before talks at noon."""
    held = Counter()
    ranked = []
    for o in day:
        is_early = o.start_datetime.astimezone(DEFAULT_TZ).hour < EVENING
        ranked.append(((held[o.org_id], o.org_type != "CLUB", is_early), o))
        held[o.org_id] += 1
    best = sorted(ranked, key=lambda pair: pair[0])[:EVENTS_PER_DAY]
    return sorted((o for _, o in best), key=lambda o: (o.start_datetime, o.id))


@campus_bp.get("/events/campus")
@public
@the_same_for_all(600, *EVENTS)
def campus_week():
    """
    Seven days of club and campus events for people who are not signed in, as {"start": "YYYY-MM-DD", "events": [...]}.

    The days start today, or some weeks later when the coming ones are quiet, as in a break. A day has at most EVENTS_PER_DAY events.
    """
    now = datetime.now(timezone.utc)
    today = now.astimezone(DEFAULT_TZ).date()
    midnight = datetime.combine(today, time(), DEFAULT_TZ)
    dates = (
        g.db.query(
            Event.id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.over_at.label("over_at"),
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.event_timezone,
            Event.title.label("series"),
            Event.poster,
            Event.picture,
            Organization.id.label("org_id"),
            Organization.name.label("org"),
            Organization.type.label("org_type"),
            Organization.logo_url,
            *SECOND,
        )
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, EventOccurrence.org_id == Organization.id)
    )
    occurrences = (
        with_second(dates)
        .filter(
            one_is("CLUB", "GROUP"),
            listed_for(),
            EventOccurrence.over_at > now,
            EventOccurrence.start_datetime >= midnight,
            EventOccurrence.start_datetime < midnight + timedelta(weeks=WEEKS_AHEAD),
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        .all()
    )

    days = [[] for _ in range(7 * WEEKS_AHEAD)]
    for o in occurrences:
        days[(o.start_datetime.astimezone(DEFAULT_TZ).date() - today).days].append(o)
    mixed = [_mix(day) for day in days]
    weeks = [sum(mixed[i : i + 7], []) for i in range(0, len(days), 7)]
    shown = next((w for w in weeks if len(w) >= FULL_WEEK), max(weeks, key=len))

    answer = jsonify(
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
                    "cohost": second_of(o),
                    "poster": poster_of(o.title, o.series, o.poster),
                    "picture": picture_path(o.id, o.picture),
                }
                for o in shown
            ],
        }
    )
    return answer, _over(o.over_at for o in shown)


@campus_bp.get("/events/next")
@public
@the_same_for_all(60, *EVENTS)
def next_events():
    """What is on now and next on campus, for a screen in a hallway: club and campus events, office hours and tutoring, soonest first. Nothing that a student holds under their own name, because nobody looks at that first."""
    now = datetime.now(timezone.utc)
    dates = (
        g.db.query(
            Event.id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.over_at.label("over_at"),
            EventOccurrence.location,
            Organization.name.label("org"),
            Organization.type.label("org_type"),
            *SECOND,
        )
        .join(Event, EventOccurrence.event_id == Event.id)
        .join(Organization, EventOccurrence.org_id == Organization.id)
    )
    occurrences = (
        with_second(dates)
        .filter(
            one_is("CLUB", "GROUP", "COURSE", "DEPARTMENT"),
            ~Event.is_class,
            listed_for(),
            ~EventOccurrence.is_all_day,
            EventOccurrence.over_at > now,
            # What has been on for days is not worth walking to now.
            EventOccurrence.start_datetime > now - timedelta(hours=12),
            EventOccurrence.start_datetime < now + timedelta(days=7),
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        .limit(NEXT_EVENTS)
        .all()
    )
    answer = jsonify(
        [
            {
                "id": o.id,
                "title": o.title,
                "start": o.start_datetime.isoformat(),
                "end": o.end_datetime.isoformat(),
                "location": o.location,
                "host": f"{o.org} and {o.second_name}" if o.second_id else o.org,
                "is_help": o.org_type in ("COURSE", "DEPARTMENT"),
            }
            for o in occurrences
        ]
    )
    return answer, _over(o.over_at for o in occurrences)


@campus_bp.get("/events/crowds")
@public
@the_same_for_all(300)
def event_crowds():
    """What lists say about who goes to the events to come, as {"41737/2027-01-18": {"going": 34}}, see crowds(). Apart from the events and a few minutes old, or every "Go" would make all lists again."""
    now = datetime.now(timezone.utc)
    found = crowds(g.db, listed_for())
    answer = {f"{id_}/{day}": crowd for (id_, day), crowd in found.items()}
    return jsonify(answer), now + CROWDS_FOR


@campus_bp.get("/academic-dates")
@public
@the_same_for_all(3600, written(AcademicDate))
def academic_dates():
    """What the university says about single days, from half a year ago on: breaks, deadlines, finals."""
    since = datetime.now(DEFAULT_TZ).date() - timedelta(days=180)
    dates = g.db.query(AcademicDate).filter(AcademicDate.day >= since)
    answer = jsonify(
        [
            {
                "day": d.day.isoformat(),
                "name": d.name,
                "note": d.note,
                "is_off": is_off(d),
            }
            for d in dates.order_by(AcademicDate.day, AcademicDate.name)
        ]
    )
    return answer, None


@the_same_for_all(300, written(Organization), MANAGED)
def _club_directory():
    """Every club without its events. It is most of what clubs() needs, and events change more often."""
    found = g.db.query(
        Organization.id,
        Organization.name,
        Organization.logo_url,
        Organization.tags,
        Organization.description,
        Organization.id.in_(managed_org_ids()).label("managed"),
    ).filter(Organization.type == "CLUB")
    answer = jsonify(
        [
            {
                "id": club.id,
                "name": club.name,
                "logo": club.logo_url,
                "tags": club.tags or [],
                "about": first_sentence(club.description),
                "managed": club.managed,
            }
            for club in found
        ]
    )
    return answer, None


@campus_bp.get("/clubs")
@public
@the_same_for_all(300, *EVENTS, MANAGED)
def clubs():
    """Every club with what it is and its next event: first those with something scheduled, soonest first, then by name those that met in the last year, then the rest"""
    db = g.db
    now = datetime.now(timezone.utc)
    today = datetime.combine(now.astimezone(DEFAULT_TZ), time(), DEFAULT_TZ)
    rows = (
        db.query(Organization.id, EventOccurrence)
        .select_from(EventOccurrence)
        .join(EventOccurrence.event)
        .join(HELD, HELD.c.event_id == Event.id)
        .join(Organization, Organization.id == HELD.c.org_id)
        .filter(
            Organization.type == "CLUB",
            listed_for(),
            # On now counts, but not something that has been going on for weeks.
            EventOccurrence.start_datetime >= today,
            EventOccurrence.over_at >= now,
        )
        .options(
            # The descriptions are most of what these tables have.
            defer(EventOccurrence.description),
            contains_eager(EventOccurrence.event).options(
                defer(Event.description), joinedload(Event.recurrence_rules)
            ),
        )
        .order_by(Organization.id, EventOccurrence.start_datetime, EventOccurrence.id)
        .distinct(Organization.id)
        .all()
    )
    repeats = how_events_repeat(db, [date for _, date in rows])
    next_events = {
        club_id: {
            "title": date.title,
            "start_datetime": date.start_datetime.isoformat(),
            "is_all_day": date.is_all_day,
            "event_timezone": date.event.event_timezone,
            "location": date.location,
            "repeats": repeats.get(date.event_id),
        }
        for club_id, date in rows
    }
    met_this_year = set(
        db.scalars(
            select(HELD.c.org_id)
            .join(EventOccurrence, EventOccurrence.event_id == HELD.c.event_id)
            .where(
                EventOccurrence.start_datetime > now - timedelta(days=365),
                EventOccurrence.start_datetime < now,
            )
            .distinct()
        )
    )

    def order(club) -> tuple:
        name = club["name"].casefold()
        if club["next"]:
            return (0, club["next"]["start_datetime"], name)
        # Those that met this year come before those that may be gone.
        return (1 if club["id"] in met_this_year else 2, "", name)

    found = [
        {**club, "next": next_events.get(club["id"])}
        for club in _club_directory().get_json()
    ]
    answer = jsonify(sorted(found, key=order))
    return answer, _over(date.over_at for _, date in rows)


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
@the_same_for_all(600, *CLASSES)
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
            Event.kind,
            Event.semester,
            Event.location,
            Event.event_timezone,
            Event.start_datetime,
            Event.end_datetime,
            RecurrenceRule.by_day,
        )
        .join(Event, Event.org_id == Course.org_id)
        .outerjoin(Event.recurrence_rules)
        .filter(Event.kind == "class", Event.semester == semester)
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
    answer = jsonify(
        {"semester": semester, "campuses": list(campuses), "courses": found}
    )
    # Another semester can begin with the next day.
    return answer, _over([])


@campus_bp.get("/courses/names")
@public
@the_same_for_all(600, *CLASSES, MANAGED)
def course_names():
    """Every course there ever was, for finding one by its number or title. `sections` says which is the largest of those called "122"."""
    sections = (
        select(Event.org_id, func.count().label("number"))
        .where(Event.kind == "class")
        .group_by(Event.org_id)
        .subquery()
    )
    rows = (
        g.db.query(
            Organization.id,
            Organization.name,
            Organization.id.in_(managed_org_ids()),
            func.coalesce(sections.c.number, 0),
        )
        .outerjoin(sections, sections.c.org_id == Organization.id)
        .filter(Organization.type == "COURSE")
    )
    answer = jsonify(
        [
            {"id": id, "name": name, "managed": managed, "sections": number}
            for id, name, managed, number in rows
        ]
    )
    return answer, None


def _find_help(db, course: Course) -> list[dict]:
    """Office hours of the course, and tutoring for it by an academic center, in a normal week."""
    now = datetime.now(timezone.utc)
    number = course.course_number
    rows = (
        db.query(EventOccurrence)
        .join(EventOccurrence.event)
        .join(Organization, EventOccurrence.org_id == Organization.id)
        .filter(
            # Without this, every date on campus is read.
            held_by(
                select(Organization.id).where(
                    or_(
                        Organization.id == course.org_id,
                        Organization.type == "DEPARTMENT",
                    )
                ),
                EventOccurrence.event_id,
            ),
            or_(
                and_(held_by([course.org_id]), ~Event.is_class),
                and_(
                    Organization.type == "DEPARTMENT",
                    EventOccurrence.title.regexp_match(
                        rf"\y{number[:2]}-?{number[2:]}\y"
                    ),
                ),
            ),
            listed_for(),
            EventOccurrence.is_all_day.is_(False),
            EventOccurrence.start_datetime >= now - RECENT_HELP,
        )
        .options(contains_eager(EventOccurrence.event))
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    )
    return weekly_hours(rows, now)


def _about(db, course: Course) -> dict | None:
    """What CMU Courses says about it, with the numbers in its requirements that have a page here."""
    if not course.about:
        return None
    needed = re.findall(
        r"\d\d-\d{3}",
        f"{course.about['prerequisites']} {course.about['corequisites']}",
    )
    known = db.scalars(
        select(Course.course_number).where(
            Course.course_number.in_([number.replace("-", "") for number in needed])
        )
    )
    return {**course.about, "known": [f"{n[:2]}-{n[2:]}" for n in known]}


@campus_bp.get("/courses/<number>")
@public
def course(number: str):
    """A course, what it is about, its sections in every semester that has not ended, its final exams to come, and when there is help in a normal week. Rooms only for people who are signed in."""
    db = g.db
    with_rooms = current_user() is not None
    number = number.replace("-", "")
    with_exams = select(func.array_agg(Event.semester.distinct())).where(
        Event.kind == "exam"
    )
    found = (
        db.query(Course, with_exams.scalar_subquery())
        .options(joinedload(Course.org))
        .filter(Course.course_number == number)
        .first()
    )
    if not found:
        abort(404, "Course not found")
    course, with_exams = found

    found = split_exams(class_events(db, [course.org_id], ALL_KINDS))
    events, exams = (by_org[course.org_id] for by_org in found)
    terms = group_sections(events, course.untimed)
    current = {
        semester: sections
        for semester, sections in terms.items()
        if is_current(semester, sections, exams)
    }
    return jsonify(
        {
            "org_id": course.org_id,
            "number": f"{number[:2]}-{number[2:]}",
            "name": course.course_name,
            "website": course.org.website,
            "about": _about(db, course),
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
            "exams": [
                {
                    "semester": exam.semester,
                    "campus": exam.location,
                    # Of those it is for. Empty: everyone in the course.
                    "sections": exam_sections(exam.title),
                    "start": exam.start_datetime.isoformat(),
                    "end": exam.end_datetime.isoformat(),
                    "room": exam.room if with_rooms else None,
                }
                for exam in exams
                if exam.end_datetime > datetime.now(timezone.utc)
            ],
            # The semesters whose final exams nobody knows yet, of any course.
            "exams_unknown": sorted(set(current) - set(with_exams or [])),
            "help": _find_help(db, course),
        }
    )
