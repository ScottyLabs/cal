"""The weekly sessions of the Student Academic Success Center: Supplemental Instruction and drop-in tutoring.

Each program has one hand-edited table per semester, reused with small changes in
format, so anything that cannot be read is reported and never guessed.
"""

import datetime as dt
import logging
import re
from collections import defaultdict
from collections.abc import Callable
from typing import NamedTuple

import bs4
from sqlalchemy import and_, select
from sqlalchemy.orm import Session as Database

from app.models.models import AgentRun, Event, Organization
from app.services.save_events import (
    WEEKDAYS,
    Listing,
    Repeats,
    ensure_categories,
    sync,
)
from app.utils.date import DEFAULT_TZ
from scraper.classes import same_section
from scraper.semester import PITTSBURGH, calendars, get_academic_calendar
from scraper.web import fetch

log = logging.getLogger(__name__)

DAY = r"(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?"
_TIME = r"(\d{1,2})(?::(\d{2}))?\s*([ap])m?\b"  # "7:30pm", "7pm" or "7:30p"
TIME_RANGE = rf"{_TIME}\s*[-\u2013]\s*{_TIME}"

_DAYS = {
    "mon": "MO",
    "tues": "TU",
    "wednes": "WE",
    "thurs": "TH",
    "fri": "FR",
    "satur": "SA",
    "sun": "SU",
}
# "Thursdays @ 6:00pm-7:00pm - POS 282", or with a comma or nothing instead of the @.
_SESSION = re.compile(
    rf"{DAY}\s*[@,]?\s*{TIME_RANGE}\s*-\s*(?P<location>.+)", re.IGNORECASE
)
# "Wednesday 3/26/2025 @ 5:00pm-7:30pm on Zoom"
_ONE_OFF = re.compile(rf"{DAY},? \d{{1,2}}/\d{{1,2}}", re.IGNORECASE)
_COURSE = re.compile(r"(\d{2})-(\d{3})\s*-?\s*(.+)")
_SEMESTER = re.compile(r"\b(Fall|Spring) 20(\d{2})\b")
# "All tutoring will begin Tuesday, September 2nd"
_BEGINS = re.compile(r"\bbegins? (\w+day), ([A-Z][a-z]{2})[a-z]*\.? (\d{1,2})")


class NotPosted(Exception):
    """SASC takes its schedules down between semesters."""


class Session(NamedTuple):
    course_num: str
    description: str
    day: str  # "MO"
    start_time: dt.time
    end_time: dt.time
    location: str


class Schedule(NamedTuple):
    semester: str  # "Fall_26"
    begins: dt.date | None
    sessions: list[Session]
    unreadable: list[str]


def find_table(html, table_id: str):
    """Return (table, semester label, begin date) or raise if there is no schedule."""
    soup = bs4.BeautifulSoup(html, "html.parser")
    table = soup.find("table", id=table_id)
    if table is None:
        raise NotPosted(f"There is no #{table_id} on the page")
    caption = " ".join(table.caption.get_text(" ").split()) if table.caption else ""
    semester = _SEMESTER.search(caption)
    if not semester:
        raise RuntimeError(f"No semester in the #{table_id} caption {caption!r}")
    term, yy = semester.groups()
    return table, f"{term}_{yy}", _begin_date(soup, 2000 + int(yy))


def _begin_date(soup, year: int) -> dt.date | None:
    m = _BEGINS.search(" ".join(soup.get_text(" ").split()))
    if not m:
        return None
    weekday, month, day = m.groups()
    begins = dt.datetime.strptime(f"{year} {month} {day}", "%Y %b %d").date()
    # A banner left over from another year names the wrong weekday.
    return begins if begins.strftime("%A") == weekday else None


def text_lines(element) -> list[str]:
    """The element's text, split at line breaks and blocks."""
    for tag in element(["br", "p", "div", "li"]):
        tag.append("\v")
    lines = [" ".join(line.split()) for line in element.get_text().split("\v")]
    return [line for line in lines if line]


def parse_course(text: str) -> tuple[str, str] | None:
    """ "15-122 Principles of..." -> ("15122", "Principles of...")"""
    m = _COURSE.fullmatch(text)
    return (m[1] + m[2], m[3]) if m else None


def parse_day(text: str) -> str | None:
    m = re.match(DAY, text, re.IGNORECASE)
    return _DAYS[m[1].lower()] if m else None


def parse_time_range(text: str) -> tuple[dt.time, dt.time] | None:
    m = re.search(TIME_RANGE, text, re.IGNORECASE)
    if not m:
        return None
    start, end = (
        dt.datetime.strptime(f"{h}:{mm or '00'}{ap}m", "%I:%M%p").time()
        for h, mm, ap in (m.groups()[:3], m.groups()[3:])
    )
    return (start, end) if start < end else None


def parse_si_page(html) -> Schedule:
    table, semester, begins = find_table(html, "si-table")
    sessions, unreadable = [], []

    for row in table("tr"):
        cells = row(["th", "td"])
        if not row.find("td"):  # column labels
            continue
        texts = [text_lines(cell) for cell in cells]
        course = parse_course(" ".join(texts[0]))
        if len(cells) != 4 or not course:
            unreadable.append(" | ".join(" ".join(t) for t in texts))
            continue

        course_num, course_name = course
        professors, leaders, times = " ".join(texts[1]), " ".join(texts[2]), texts[3]
        for line in times:
            # "Dates, times & locations ... will be announced in class."
            if _ONE_OFF.match(line) or not re.search(r"\d", line):
                log.info("Skipped, not a weekly session: %s %s", course_num, line)
                continue
            m = _SESSION.fullmatch(line)
            day, time_range = parse_day(line), parse_time_range(line)
            if not m or not day or not time_range or parse_time_range(m["location"]):
                unreadable.append(f"{course_num} {line}")
                continue
            sessions.append(
                Session(
                    course_num=course_num,
                    description=f"{course_name} ({professors}) with {leaders}",
                    day=day,
                    start_time=time_range[0],
                    end_time=time_range[1],
                    location=m["location"],
                )
            )

    return Schedule(semester, begins, sessions, unreadable)


def parse_tutoring_page(html) -> Schedule:
    table, semester, begins = find_table(html, "dropintable")
    # Some semesters: "All Drop-In Tutoring Sessions are from 8:00pm - 10:00pm (unless otherwise noted)"
    default_time = parse_time_range(table.caption.get_text(" "))
    sessions, unreadable = [], []

    courses = []
    for row in table("tr"):
        cells = [" ".join(text_lines(cell)) for cell in row("td")]
        if not cells:  # column labels
            continue
        # A course that meets on several days spans rows, and only the first has the <th>.
        if row.th:
            # One per line, or joined as "15-150 Functional Programming, & 15-151 ...".
            names = re.split(
                r"[\s,&]*\b(?=\d{2}-\d{3}\b)", " ".join(text_lines(row.th))
            )
            courses = [parse_course(name) for name in names if name]

        day = parse_day(cells[0])
        # The time has been in the day cell and in the location cell.
        time_range = parse_time_range(" ".join(cells[:2])) or default_time
        known = [course for course in courses if course]
        if len(cells) != 3 or not day or not time_range or known != courses:
            unreadable.append(" ".join(row.get_text(" ").split()))
            continue

        location = re.sub(rf"\(?{TIME_RANGE}\)?", "", cells[1], flags=re.IGNORECASE)
        for course_num, course_name in known:
            sessions.append(
                Session(
                    course_num=course_num,
                    description=f"{course_name} with {cells[2]}",
                    day=day,
                    start_time=time_range[0],
                    end_time=time_range[1],
                    location=location.strip(),
                )
            )

    return Schedule(semester, begins, sessions, unreadable)


class Program(NamedTuple):
    name: str
    title: str  # Before the course in the title of an event.
    url: str
    parse: Callable[[str | bytes], Schedule]


SI = Program(
    "SI",
    "Supplemental Instruction",
    "https://www.cmu.edu/student-success/programs/supp-inst.html",
    parse_si_page,
)
# One-on-one tutoring is by appointment and has no schedule.
TUTORING = Program(
    "Peer Tutoring",
    "Peer Tutoring",
    "https://www.cmu.edu/student-success/programs/tutoring.html",
    parse_tutoring_page,
)


def read(program: Program, today: dt.date) -> Schedule | None:
    """What the page lists, or None when that is over or not posted yet. The page names its semester, so last semester's never fills the next one."""
    try:
        schedule = program.parse(fetch(program.url).content)
    except NotPosted:
        semesters = (campuses[PITTSBURGH] for campuses in calendars().values())
        # SASC starts in the second week of classes.
        if any(
            c.first_day + dt.timedelta(weeks=3) <= today <= c.last_day
            for c in semesters
        ):
            raise
        log.info("%s is not posted yet", program.name)
        return None
    if get_academic_calendar(schedule.semester).last_day < today:
        log.info("%s: %s is over", program.name, schedule.semester)
        return None
    if not schedule.sessions:
        raise RuntimeError(f"There are no {program.name} sessions on the page")
    return schedule


def save(
    db: Database, run: AgentRun, program: Program, schedule: Schedule | None
) -> None:
    if schedule is None:
        return
    org_id = sasc(db)
    names = {category(program, session) for session in schedule.sessions}
    categories = {name: ensure_categories(db, {org_id}, name)[org_id] for name in names}
    listings = build(schedule, program, org_id, categories)
    sync(
        db,
        run,
        listings,
        and_(Event.source_url == program.url, Event.semester == schedule.semester),
        SAME_SESSION,
        whole=True,
        # What could not be read may be what is missing.
        most_gone=0 if schedule.unreadable else max(3, len(listings) // 5),
    )
    if schedule.unreadable:
        log.error(
            "Could not read a part of %s: %s",
            program.url,
            "; ".join(schedule.unreadable),
        )


def sasc(db: Database) -> int:
    org = db.scalar(select(Organization).where(Organization.unique_name == "SASC"))
    if not org:
        org = Organization(
            name="SASC",
            description="Student Academic Success Center",
            type="DEPARTMENT",
        )
        db.add(org)
        db.flush()
    return org.id


# By the course, so that a session whose title is written in another way keeps its row, and with it who goes there.
SAME_SESSION = same_section(lambda event: re.sub(r"\D", "", event.title))


def title(program: Program, session: Session) -> str:
    """ "Supplemental Instruction 21-127" """
    course = session.course_num
    return f"{program.title} {course[:2]}-{course[2:]}"


def category(program: Program, session: Session) -> str:
    """ "SI 21127", which only the people who run SASC's page see. It stays as it is, because someone's role can be for one of them."""
    return f"{program.name} {session.course_num}"


def build(
    schedule: Schedule, program: Program, org_id: int, categories: dict[str, int]
) -> list[Listing]:
    """One weekly event per session, until the last day of classes."""
    calendar = get_academic_calendar(schedule.semester)
    # SASC starts in the second week of classes and says when in a banner that it later takes down.
    # The event's own start must not depend on that banner, or a rerun could not tell a Tuesday session from a Thursday one.
    second_week = _next(calendar.first_day + dt.timedelta(days=1), "MO")
    begins = second_week
    if schedule.begins and calendar.first_day <= schedule.begins <= calendar.last_day:
        begins = schedule.begins

    # Two sections of a course that share a session are one event.
    shared = defaultdict(list)
    for s in schedule.sessions:
        shared[s._replace(description="")].append(s.description)

    listings = []
    for s, descriptions in shared.items():
        first, start = _next(second_week, s.day), _next(begins, s.day)
        listings.append(
            Listing(
                {
                    "org_id": org_id,
                    "title": title(program, s),
                    "semester": schedule.semester,
                    "start_datetime": _at(first, s.start_time),
                    "end_datetime": _at(first, s.end_time),
                    "location": s.location,
                    "is_all_day": False,
                    "event_timezone": DEFAULT_TZ.key,
                    "category_id": categories[category(program, s)],
                    "description": "\n".join(dict.fromkeys(descriptions)),
                    "event_type": "ACADEMIC",
                    "source_url": program.url,
                },
                Repeats(
                    _at(start, s.start_time),
                    (s.day,),
                    until=_at(calendar.last_day, dt.time(23, 59, 59)),
                    skip=frozenset(
                        _at(day, s.start_time)
                        for day in _days_off(calendar, s)
                        if WEEKDAYS[day.weekday()] == s.day
                    ),
                ),
            )
        )
    return listings


def _at(day: dt.date, time: dt.time) -> dt.datetime:
    return dt.datetime.combine(day, time, tzinfo=DEFAULT_TZ)


def _days_off(calendar, session: Session) -> set[dt.date]:
    """SASC stops on the Friday before a break and is back on the Sunday before
    classes are ("Services will resume Sunday 10/19"), so a weekend goes with
    the Monday after it."""
    days = calendar.days_off(session.course_num, session.start_time)
    mondays = [day for day in days if day.weekday() == 0]
    weekends = {day - dt.timedelta(days=n) for day in mondays for n in (1, 2)}
    return {day for day in days if day.weekday() != 6} | weekends


def _next(day: dt.date, weekday: str) -> dt.date:
    return day + dt.timedelta(days=(WEEKDAYS.index(weekday) - day.weekday()) % 7)
