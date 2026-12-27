"""What the courses of the coming semesters are about, from CMU Courses, which is ScottyLabs too."""

import re
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.models import AgentRun, Course
from app.services.db import get_session
from scraper.semester import terms_ahead
from scraper.text import read_each
from scraper.web import fetch

URL = "https://course.apis.scottylabs.org/courses"
# It answers for many at once, so a semester takes about 25 requests.
AT_ONCE = 100
_NOTHING = re.compile(r"(tb[ad]|none|n/a|no course description provided)?\W*", re.I)


def read(today: date) -> dict[str, dict | None]:
    """{"15122": what it is about, or None when CMU Courses does not say}"""
    with get_session() as db:
        numbers = db.scalars(
            select(Course.course_number)
            .where(Course.semesters.op("&&")(terms_ahead(today)))
            .order_by(Course.course_number)
        ).all()
    found: dict[str, dict | None] = dict.fromkeys(numbers)
    for i in range(0, len(numbers), AT_ONCE):
        ids = [f"{number[:2]}-{number[2:]}" for number in numbers[i : i + AT_ONCE]]
        rows = fetch(URL, params={"courseID": ids}).json()
        courses, odd = read_each(rows, _read, "courses of CMU Courses")
        found |= courses
        for row in odd:
            # What we have of it stays.
            found.pop(str(row.get("courseID")).replace("-", ""), None)
    if sum(about is None for about in found.values()) > len(found) / 2:
        raise RuntimeError("CMU Courses says nothing about most of the courses")
    return found


def _read(course: dict) -> tuple[str, dict[str, str] | None]:
    return course["courseID"].replace("-", ""), parse(course)


def parse(course: dict) -> dict[str, str] | None:
    description = " ".join((course["desc"] or "").split())
    about = {
        "units": units(course["units"] or ""),
        "description": "" if _NOTHING.fullmatch(description) else description,
        "prerequisites": requirements(course["prereqString"] or ""),
        "corequisites": ", ".join(course["coreqs"] or ()),
    }
    return about if any(about.values()) else None


def units(text: str) -> str:
    """ "12.0" is "12 units", "9,12" is "9 or 12 units" and "3-18" is "3 - 18 units"."""
    if text == "VAR":
        return "Variable units"
    numbers = re.findall(r"\d+(?:\.\d+)?", text)
    if not numbers:
        return ""
    *others, last = (f"{float(number):g}" for number in numbers)
    if not others:
        return f"{last} unit{'' if last == '1' else 's'}"
    if "-" in text:
        return f"{others[0]} - {last} units"
    return f"{', '.join(others)} or {last} units"


def requirements(text: str) -> str:
    """ "(15122) and (21127 or 15151)" is "15-122 and (21-127 or 15-151)"."""
    if _NOTHING.fullmatch(text):
        return ""
    text = re.sub(r"\((\d{5})\)", r"\1", text)
    return re.sub(r"\b(\d\d)(\d{3})\b", r"\1-\2", text)


def save(db: Session, run: AgentRun, found: dict[str, dict | None]) -> None:
    for course in db.scalars(select(Course).where(Course.course_number.in_(found))):
        course.about = found[course.course_number]
