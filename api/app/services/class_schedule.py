"""Someone's classes from a picture of their schedule, as SIO, Stellic or anything else shows it, or from the PDF that SIO prints."""

import io
import re
from typing import NamedTuple

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from app.models.going import choose_section
from app.models.models import Course, Schedule
from app.models.schedule_org import create_schedule_org
from app.models.schedule_sections import (
    Section,
    class_events,
    current_semester,
    group_sections,
    untimed_sections,
)
from app.services import ai

TASK = """You read a picture of a student's class schedule at Carnegie Mellon University.
List each course once, with every section label that the picture gives for it, such as "Lec 2", "B" or "A3".
Leave out courses that are dropped or on a waitlist. If it does not show a class schedule, list nothing."""
SCHEMA = {
    "type": "object",
    "properties": {
        "semester": {
            "type": "string",
            "description": 'Like "Spring 2027". Empty if the picture does not say',
        },
        "courses": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "number": {"type": "string", "description": 'Like "15-122"'},
                    "sections": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["number", "sections"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["semester", "courses"],
    "additionalProperties": False,
}
MAX_COURSES = 20
MAX_PAGES = 5


class OtherSemester(Exception):
    """In words for the student."""


class Seen(NamedTuple):
    semester: str
    # {"15122": ["Lec 2", "B"]}
    courses: dict[str, list[str]]


def read(jpeg: bytes) -> Seen:
    answer = ai.ask(TASK, [ai.picture(jpeg)], SCHEMA)
    courses: dict[str, list[str]] = {}
    items = answer.get("courses")
    for item in (items if isinstance(items, list) else [])[:MAX_COURSES]:
        if not isinstance(item, dict):
            continue
        number = re.fullmatch(r"(\d\d)\W?(\d{3})", str(item.get("number")).strip())
        labels = item.get("sections")
        if number:
            courses.setdefault(number[1] + number[2], []).extend(
                str(label) for label in (labels if isinstance(labels, list) else [])
            )
    return Seen(str(answer.get("semester") or "").strip(), courses)


def read_pdf(pdf: bytes) -> Seen:
    """What SIO prints is text, which needs no AI. What it plans or has a waitlist for is in other parts of it."""
    try:
        pages = PdfReader(io.BytesIO(pdf)).pages
        text = "\n".join(page.extract_text() for page in pages[:MAX_PAGES])
    except (PyPdfError, ValueError, KeyError, RecursionError):
        return Seen("", {})
    official = re.search(
        r"Official Schedule\s*for\s+(\w+ \d{4})(.*?)(?=\n\s*(?:Waitlist|Official)|\Z)",
        text,
        re.S,
    )
    if not official:
        return Seen("", {})
    courses: dict[str, list[str]] = {}
    for number, label in re.findall(r"^\s*(\d{5}) (\w{1,3})\s*$", official[2], re.M):
        courses.setdefault(number, []).append(label)
    return Seen(official[1], dict(list(courses.items())[:MAX_COURSES]))


def add(db, schedule: Schedule, seen: Seen) -> dict[str, list[str]]:
    """Adds the courses, and chooses the sections that are known. The others are for the student to choose."""
    semester = current_semester(db)
    if not semester:
        return {"added": [], "missing": [_shown(number) for number in seen.courses]}
    name = semester.replace("_", " 20")
    is_term = re.compile(r"(Spring|Fall) 20\d\d").fullmatch
    if is_term(seen.semester) and is_term(name) and seen.semester != name:
        raise OtherSemester(
            f"This is your {seen.semester} schedule. Upload the one for {name}."
        )

    org_ids = {
        number: org_id
        for number, org_id in db.query(Course.course_number, Course.org_id).filter(
            Course.course_number.in_(seen.courses)
        )
    }
    untimed = untimed_sections(db, org_ids.values())
    added = []
    for number, labels in seen.courses.items():
        org_id = org_ids.get(number)
        sections = (
            group_sections(class_events(db, [org_id]), untimed.get(org_id)).get(
                semester
            )
            if org_id
            else None
        )
        if not org_id or not sections:
            continue
        create_schedule_org(db, schedule_id=schedule.id, org_id=org_id)
        for section in _matching(sections, labels):
            choose_section(db, schedule, org_id, semester, section)
        added.append(number)
    return {
        "added": [_shown(number) for number in added],
        "missing": [_shown(number) for number in seen.courses if number not in added],
    }


def _shown(number: str) -> str:
    return f"{number[:2]}-{number[2:]}"


def _matching(sections: list[Section], labels: list[str]) -> list[str]:
    """At most one lecture and one section. Of several that match, one was read wrong, so the student chooses."""
    by_name = {section.name.upper(): section.name for section in sections}
    found = {
        name for label in labels if (name := by_name.get(_name_of(label, by_name)))
    }
    lectures = [name for name in found if Section(name).is_lecture]
    others = [name for name in found if not Section(name).is_lecture]
    return [names[0] for names in (lectures, others) if len(names) == 1]


def _name_of(label: str, by_name: dict[str, str]) -> str:
    """SIO can say "2 (Lec)", "Lecture 2" or only "2" for "Lec 2"."""
    words = re.findall(r"[A-Z]+\d*|\d+", label.upper())
    numbers = [word for word in words if word.isdigit()]
    if any(word.startswith("LEC") for word in words):
        return " ".join(["LEC", *numbers[:1]])
    name = next((word for word in reversed(words) if word in by_name), "")
    return name or " ".join(["LEC", *numbers[:1]])
