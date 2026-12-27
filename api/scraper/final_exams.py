"""The final exams of a semester, from the PDF that the university posts at the same address every semester.

Its text has a line for each section, like

    15122 1 PRIN IMPRTV COMPTATN Monday, December 9, 2024 01:00pm-04:00pm In Person GHC 4401-GHC 4307 NAME FIRST (id)

Until the schedule is there, it only says when it will be.
"""

import io
import logging
import re
import unicodedata
from collections import defaultdict
from datetime import date, datetime
from typing import NamedTuple

from pypdf import PdfReader
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.models.models import AgentRun, Course, Event
from app.models.schedule import FINALS
from app.models.schedule_sections import (
    EXAM,
    Section,
    class_events,
    group_sections,
    untimed_sections,
)
from app.services.save_events import Listing, ensure_categories, sync
from app.utils.date import DEFAULT_TZ
from scraper.semester import calendars, get_academic_calendar
from scraper.web import fetch

log = logging.getLogger(__name__)

SOURCE_URL = "https://www.cmu.edu/hub/docs/final-exams.pdf"
# Of the lines that cannot be read, and of the sections that no course has. In five semesters it was at most one in 500 and one in 100.
MOST_UNREAD = 0.02
MOST_UNKNOWN = 0.1

_DAYS = "Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday"
_TIME = r"\d\d:\d\d ?[ap]m"
# The title is cut where the column ends, so the day can follow without a space. In some semesters the date has no year.
_ROW = re.compile(
    rf"(?P<course>\d{{5}}) (?:(?P<section>\d{{1,2}}|[A-Z]{{1,3}}\d?) )?.*?"
    rf"(?P<weekday>{_DAYS}), (?P<day>[A-Z][a-z]+ \d{{1,2}})(?:, (?P<year>\d{{4}}))? "
    rf"(?P<start>{_TIME}) ?- ?(?P<end>{_TIME})(?P<rest>.*)"
)
# "In Person Canceled 17apr2024", "Canceled 12/4 Canceled 12/4", "Take Home Take Home"
_NO_EXAM = re.compile(r"(In Person |Remote )?(Cancell?ed|Take Home)", re.IGNORECASE)
# "LAST FIRST (id), LAST FIRST (id)"
_PEOPLE = re.compile(r"(?:(?:^| )[^\W\d_a-z](?:[^\W\d_a-z]|['.-])*,?)+ \([a-z][\w-]*\)")
_NOTE = re.compile(r"\((?:[^)]*chang[^)]*|TB[AD])\)", re.IGNORECASE)
_ROOM = re.compile(r"([A-Z]{2,4}|[A-Z0-9]{3}) ?([A-Z]{0,2}\d+[A-Z]{0,2})")


class Exam(NamedTuple):
    semester: str
    course: str  # "15122"
    # "1" or "A". None for all of the course.
    section: str | None
    start: datetime
    end: datetime
    room: str | None


def read(today: date) -> list[Exam]:
    pages = PdfReader(io.BytesIO(fetch(SOURCE_URL).content)).pages
    return parse("\n".join(page.extract_text() for page in pages))


def parse(text: str) -> list[Exam]:
    """Nothing before the schedule is posted, and for a semester whose class days are not known."""
    text = unicodedata.normalize("NFKC", text).replace("\u2010", "-")
    lines = [" ".join(line.split()) for line in text.splitlines()]
    # A line that has only a part of an exam counts too, as one that cannot be read.
    lines = [
        line
        for line in lines
        if re.match(r"\d{5}\b", line) or re.search(rf"({_DAYS}), .*{_TIME}", line)
    ]
    if not lines:
        if not re.search(r"\bposted by\b", text):
            raise RuntimeError("There are no exams in the PDF, and no date for them")
        log.info("The final exams are not posted yet")
        return []

    rows = [_ROW.fullmatch(line) for line in lines]
    by_semester = {label: _exams(rows, label) for label in calendars()}
    semester = max(by_semester, key=lambda label: len(by_semester[label]))
    found = by_semester[semester]
    if not found and any(rows):
        log.info("The final exams are of another semester")
        return []
    unread = len(lines) - len(found)
    if unread > len(lines) * MOST_UNREAD:
        raise RuntimeError(f"Could not read {unread} of {len(lines)} exams")
    if unread:
        log.warning("Could not read %s of %s exams", unread, len(lines))
    exams = [exam for exam in found if exam]
    log.info("%s exams, %s canceled or to take home", len(exams), found.count(None))
    return exams


def _exams(rows: list[re.Match | None], semester: str) -> list[Exam | None]:
    """The rows that are in the finals of this semester. None for one that says that there is no exam to be at."""
    last_day = get_academic_calendar(semester).last_day
    exams = []
    for row in rows:
        if not row:
            continue
        try:
            day = datetime.strptime(
                f"{row['day']} {row['year'] or last_day.year}", "%B %d %Y"
            )
            start, end = (
                datetime.combine(
                    day,
                    datetime.strptime(row[name].replace(" ", ""), "%I:%M%p").time(),
                    DEFAULT_TZ,
                )
                for name in ("start", "end")
            )
        except ValueError:
            continue
        is_finals = last_day < day.date() <= last_day + FINALS
        if not is_finals or f"{day:%A}" != row["weekday"] or end <= start:
            continue
        rest = row["rest"].strip()
        exams.append(
            None
            if _NO_EXAM.match(rest)
            else Exam(semester, row["course"], row["section"], start, end, room(rest))
        )
    return exams


def room(text: str) -> str | None:
    """ "In Person DH 2210-DH 2315-POS 153 NAME FIRST (id)" is "DH 2210, 2315, POS 153"."""
    people = _PEOPLE.search(text)
    place = _NOTE.sub("", text[: people.start()] if people else text).strip()
    mode = next((m for m in ("In Person", "Remote") if place.startswith(m)), "")
    place = place.removeprefix(mode).strip()
    if not place or re.match(r"(TB[AD]|In Person|Remote)\b", place):
        return "Remote" if "Remote" in (mode, place) else None
    rooms, building = [], ""
    for part in re.split(r" ?[-&] ?", place):
        match = _ROOM.fullmatch(part)
        # Without people after it, anything else could be the name of one.
        if not match and not people:
            return None
        if match and match[1] != building:
            building = match[1]
            part = f"{building} {match[2]}"
        elif match:
            part = match[2]
        rooms.append(part)
    return ", ".join(rooms)


def save(db: Session, run: AgentRun, exams: list[Exam]) -> None:
    if not exams:
        return
    semester = exams[0].semester
    listings = build(db, exams, semester)
    categories = ensure_categories(db, {item[0] for item in listings}, "Exams")
    sync(
        db,
        run,
        [
            Listing({**fields, "org_id": org_id, "category_id": categories[org_id]})
            for org_id, fields in listings
        ],
        and_(Event.kind == "exam", Event.semester == semester),
        SAME_EXAM,
        whole=True,
    )


def build(db: Session, exams: list[Exam], semester: str) -> list[tuple[int, dict]]:
    """[(org id, the columns of its event)]: one for the sections that have their exam at the same time in the same rooms."""
    courses = {
        course.course_number: course
        for course in db.scalars(
            select(Course).where(Course.course_number.in_({e.course for e in exams}))
        )
    }
    events = defaultdict(list)
    org_ids = [course.org_id for course in courses.values()]
    for event in class_events(db, org_ids):
        events[event.org_id].append(event)
    untimed = untimed_sections(db, org_ids)

    together = defaultdict(list)
    sections: dict[str, list[Section]] = {}
    unknown = []
    for exam in exams:
        course = courses.get(exam.course)
        if exam.course not in sections:
            terms = course and group_sections(
                events[course.org_id], untimed.get(course.org_id)
            )
            sections[exam.course] = terms.get(semester, []) if terms else []
        named = find_sections(sections[exam.course], exam.section)
        if not named:
            unknown.append(f"{exam.course} {exam.section}")
        for section in named:
            key = exam.course, section.location, exam.start, exam.end, exam.room
            together[key].append(section)
    if unknown:
        log.info("No such section: %s", ", ".join(unknown))
    if len(unknown) > max(1, len(exams) * MOST_UNKNOWN):
        raise RuntimeError(f"{len(unknown)} of {len(exams)} exams have no section")

    return [
        (
            courses[number].org_id,
            {
                "title": _title(number, named, sections[number]),
                "semester": semester,
                "start_datetime": start,
                "end_datetime": end,
                "location": campus,
                "room": rooms,
                "is_all_day": False,
                "event_timezone": DEFAULT_TZ.key,
                "description": f"{courses[number].course_name} :: {number} {EXAM}",
                "event_type": "ACADEMIC",
                "kind": "exam",
                "source_url": SOURCE_URL,
            },
        )
        for (number, campus, start, end, rooms), named in together.items()
    ]


def find_sections(sections: list[Section], label: str | None) -> list[Section]:
    """The PDF calls "Lec 2" only "2". The one lecture of a course is "1" there and "Lec" in the Schedule of Classes."""
    if label is None:
        return sections
    names = [f"Lec {label}", label, *(["Lec"] if label == "1" else [])]
    by_name = {section.name: section for section in sections}
    return next(([by_name[name]] for name in names if name in by_name), [])


def _title(number: str, named: list[Section], sections: list[Section]) -> str:
    """Everyone in the course has the exam when all of its lectures do, or all of its other sections."""
    here = [s for s in sections if s.location == named[0].location]
    names = {section.name for section in named}
    is_for_all = any(
        kind and names >= kind
        for kind in (
            {s.name for s in here if s.is_lecture},
            {s.name for s in here if not s.is_lecture},
        )
    )
    title = f"{number} {EXAM}"
    # In the order of the course.
    of = ", ".join(section.name for section in here if section.name in names)
    return title if is_for_all else f"{title} {of}"


# One that moved, or that is for other sections now, is still the same exam.
SAME_EXAM = (
    lambda event: (event.org_id, event.location, event.title, event.start_datetime),
    lambda event: (event.org_id, event.location, event.title),
    lambda event: (event.org_id, event.location, event.start_datetime),
    lambda event: (event.org_id, event.location),
)
