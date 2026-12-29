"""The classes of a semester, from the public Schedule of Classes."""

import logging
import re
from collections import defaultdict
from collections.abc import Callable, Hashable
from datetime import date, datetime, time
from typing import NamedTuple
from zoneinfo import ZoneInfo

import bs4
from sqlalchemy import and_, select
from sqlalchemy.orm import Session, joinedload

from app.models.models import Admin, AgentRun, Course, Event, Organization
from app.models.schedule_sections import MEETINGS
from app.services.save_events import (
    WEEKDAYS,
    Listing,
    Repeats,
    ensure_categories,
    in_order,
    sync,
)
from app.utils.date import DEFAULT_TZ
from scraper.semester import (
    get_academic_calendar,
    has_begun,
    terms_ahead,
    what_is_missing,
)
from scraper.text import refuse_many
from scraper.web import fetch

log = logging.getLogger(__name__)

# The same address every year.
PAGES = {
    "Fall": "https://enr-apps.as.cmu.edu/assets/SOC/sched_layout_fall.htm",
    "Spring": "https://enr-apps.as.cmu.edu/assets/SOC/sched_layout_spring.htm",
}
SOURCE_URL = "https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/completeSchedule"
DAYS = dict(zip("MTWRFSU", WEEKDAYS))
# The others are on Pittsburgh time.
TIMEZONES = {
    "Doha, Qatar": ZoneInfo("Asia/Qatar"),
    "Kigali, Rwanda": ZoneInfo("Africa/Kigali"),
    "Lisbon, Portugal": ZoneInfo("Europe/Lisbon"),
    "Los Angeles, California": ZoneInfo("America/Los_Angeles"),
    "San Jose, California": ZoneInfo("America/Los_Angeles"),
}
# What a lecture has from then on beside its usual time is mostly for its exams.
EVENING = time(18)
_SEMESTER = re.compile(r"Semester:\s*(\w+)\s+20(\d\d)")


class Section(NamedTuple):
    """A row of the page. A section that meets at several times has several. One whose time is not known yet has none."""

    semester: str
    course: str  # "15122"
    name: str
    section: str  # "Lec 1", "A"
    days: str  # "TR"
    start: time | None
    end: time | None
    campus: str
    # Its time could not be read, so what we have of it stays.
    is_odd: bool = False


def read(today: date) -> list[Section]:
    """The classes of every semester that is not over and has been posted."""
    sections = []
    if missing := what_is_missing(today):
        log.error("The class days are not known: %s", ", ".join(missing))
    for semester in terms_ahead(today):
        html = fetch(PAGES[semester.split("_")[0]]).text
        posted = semester_of(html)
        if posted == semester:
            sections += parse(html, semester)
        elif has_begun(semester, today):
            raise RuntimeError(f"The page has {posted} and not {semester}")
        else:
            log.info("%s is not posted yet", semester)
    return sections


def semester_of(html: str) -> str:
    match = _SEMESTER.search(html[:4000])
    if not match:
        raise RuntimeError("The page does not say of which semester it is")
    return f"{match[1]}_{match[2]}"


def parse(html: str, semester: str) -> list[Section]:
    # Some rows are not opened.
    html = re.sub(r"(</TR>)\s*(<TD)", r"\1\n<TR>\2", html, flags=re.IGNORECASE)
    sections = []
    # What a row leaves out is as in the row above.
    title = section = ""
    for table in bs4.BeautifulSoup(html, "html.parser")("table", border="0"):
        rows = table("tr")
        if not any(row.find("b", string="Course") for row in rows[:3]):
            continue
        course = name = ""
        for row in rows:
            cells = [cell.text.strip() for cell in row("td")]
            if len(cells) < 7:
                continue
            if cells[0]:
                course, name = cells[0], cells[1]
                title = name
            elif cells[1]:
                name = f"{title} {cells[1]}"
            section = cells[3] or section
            days, start, end = cells[4:7]
            if not course.isdigit():
                continue
            campus = cells[7] if len(cells) > 7 else "TBA"
            row = Section(semester, course, name, section, "", None, None, campus)
            if days != "TBA" and start:
                try:
                    times = parse_time(start), parse_time(end)
                    is_odd = not DAYS.keys() >= set(days)
                except ValueError:
                    is_odd = True
                if is_odd:
                    log.error("Could not read a time of %s %s", course, section)
                    row = row._replace(is_odd=True)
                else:
                    row = row._replace(days=days, start=times[0], end=times[1])
            sections.append(row)
    refuse_many(sum(section.is_odd for section in sections), len(sections), "classes")
    timed = [section for section in sections if section.start]
    if not timed:
        raise RuntimeError(f"There are no classes on the page of {semester}")
    # A course without any time, such as a thesis, has nothing for a calendar.
    offered = {section.course for section in timed}
    known = {(section.course, section.section) for section in timed}
    return [
        section
        for section in sections
        if section.start
        or section.is_odd
        or section.course in offered
        and (section.course, section.section) not in known
    ]


def parse_time(text: str) -> time:
    return datetime.strptime(text, "%I:%M%p").time()


def save(db: Session, run: AgentRun, sections: list[Section]) -> None:
    org_ids = save_courses(db, sections)
    categories = {
        name: ensure_categories(db, set(org_ids.values()), name)
        for name in ("Lectures", "Recitations")
    }
    by_semester = defaultdict(list)
    for section in sections:
        by_semester[section.semester].append(section)
    odd = {
        (section.semester, f"{section.course} {section.section}")
        for section in sections
        if section.is_odd
    }
    for semester, rows in by_semester.items():
        sync(
            db,
            run,
            build(rows, org_ids, categories),
            and_(Event.kind.in_(MEETINGS), Event.semester == semester),
            SAME_SECTION,
            whole=True,
            unsure=lambda row: (row.semester, row.title) in odd,
        )


def save_courses(db: Session, sections: list[Section]) -> dict[str, int]:
    """{course number: org id}. A course with a new title keeps its org, and so its followers. One that is not offered any more loses the semester, and stays for those before."""
    names, semesters = {}, defaultdict(set)
    # Also empty, so that a section leaves it once its time is known.
    untimed = defaultdict(lambda: defaultdict(dict))
    for section in sections:
        without = untimed[section.course][section.semester]
        if not section.start:
            without[section.section] = section.campus
        if section.semester not in semesters[section.course]:
            names[section.course] = section.name
            semesters[section.course].add(section.semester)

    courses = {
        course.course_number: course
        for course in db.scalars(select(Course).options(joinedload(Course.org)))
    }
    for semester in {section.semester for section in sections}:
        gone = [
            course
            for number, course in courses.items()
            if semester in (course.semesters or ())
            and semester not in semesters[number]
        ]
        if len(gone) > max(25, len(names) // 5):
            log.warning(
                "%s courses are missing from %s, so all stay", len(gone), semester
            )
            continue
        for course in gone:
            course.semesters = [s for s in course.semesters or () if s != semester]
            left = {k: v for k, v in (course.untimed or {}).items() if k != semester}
            course.untimed = left or None
    orgs = {
        org.unique_name: org
        for org in db.scalars(select(Organization).where(Organization.type == "COURSE"))
    }
    managed = set(db.scalars(select(Admin.org_id)))
    for number, name in names.items():
        unique_name = f"{number[:2]}-{number[2:]} {name}"
        course = courses.get(number)
        if not course:
            org = orgs.get(unique_name) or Organization(name=unique_name)
            course = courses[number] = Course(course_number=number, org=org)
            db.add(course)
        org = course.org
        if orgs.get(unique_name, org) is org:
            orgs[unique_name] = org
            org.unique_name = unique_name
        org.type = "COURSE"
        org.tags = ["SOC"]
        if org.id not in managed:
            org.description = name
        course.course_name = name
        now = {**(course.untimed or {}), **untimed[number]}
        course.untimed = {
            term: labels for term, labels in now.items() if labels
        } or None
        course.semesters = sorted({*(course.semesters or ()), *semesters[number]})
    db.flush()
    return {number: courses[number].org_id for number in names}


def build(
    sections: list[Section], org_ids: dict[str, int], categories: dict[str, dict]
) -> list[Listing]:
    """An event for each time at which a section meets."""
    meetings = defaultdict(list)
    for s in sections:
        if not s.start:
            continue
        meetings[s.course, s.section, s.semester, s.start, s.end, s.campus].append(s)
    starts = defaultdict(set)
    for number, section, semester, start, _, campus in meetings:
        starts[number, section, semester, campus].add(start)
    with_lecture = {(s.course, s.campus) for s in sections if is_lecture(s.section)}

    listings = []
    for (number, section, semester, start, end, campus), rows in meetings.items():
        org_id = org_ids[number]
        # A letter is a recitation only where the course also has a lecture on this campus. Else it is the class itself.
        recitation = (number, campus) in with_lecture and not is_lecture(section)
        category = "Recitations" if recitation else "Lectures"
        by_day = min(starts[number, section, semester, campus]) < EVENING
        is_evening = is_lecture(section) and by_day and start >= EVENING
        calendar = get_academic_calendar(semester, campus)
        first_day, last_day = calendar.section_dates(section)
        tz = TIMEZONES.get(campus, DEFAULT_TZ)
        first = datetime.combine(first_day, start, tzinfo=tz)
        days = in_order({DAYS[letter] for row in rows for letter in row.days})
        listings.append(
            Listing(
                {
                    "org_id": org_id,
                    "title": f"{number} {section}",
                    "semester": semester,
                    "start_datetime": first,
                    "end_datetime": datetime.combine(first_day, end, tzinfo=tz),
                    "location": campus,
                    "is_all_day": False,
                    "event_timezone": tz.key,
                    "category_id": categories[category][org_id],
                    "description": f"{rows[0].name} :: {number} {section}",
                    "kind": "evening" if is_evening else "class",
                    "source_url": SOURCE_URL,
                },
                Repeats(
                    first,
                    days,
                    until=datetime.combine(last_day, time(23, 59, 59), tzinfo=tz),
                    skip=frozenset(
                        datetime.combine(day, start, tzinfo=tz)
                        for day in calendar.days_off(number, start)
                        if WEEKDAYS[day.weekday()] in days
                    ),
                ),
            )
        )
    return listings


def is_lecture(section: str) -> bool:
    return section.upper().startswith("LEC")


def _when(event: Event) -> tuple[datetime, datetime]:
    tz = ZoneInfo(event.event_timezone)
    return event.start_datetime.astimezone(tz), event.end_datetime.astimezone(tz)


def same_section(
    name: Callable[[Event], str],
) -> tuple[Callable[[Event], Hashable], ...]:
    """The keys for sync(), from what a section is called. One that moved, or a corrected semester, is still the same section."""

    def same_dates(event: Event) -> tuple:
        return (name(event), *_when(event), event.location)

    def same_times(event: Event) -> tuple:
        start, end = _when(event)
        return (name(event), start.time(), end.time(), event.location)

    return same_dates, same_times, name


SAME_SECTION = same_section(lambda event: event.title)
