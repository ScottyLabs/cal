"""The first day of classes, breaks, deadlines and finals, from the "Academic Calendar" of https://events.cmu.edu."""

import re
from datetime import date

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.models.models import AcademicDate, AgentRun
from scraper.text import read_each
from scraper.university import html_text
from scraper.web import fetch

FEED_URL = (
    "https://events.cmu.edu/live/json/events/group/Academic%20Calendar"
    "/paginate/1000/response_fields/summary"
)
# For those who teach.
_NOT_FOR_STUDENTS = re.compile(r"\bGrades Due\b")
# "Semester & Mini-4 Voucher Deadline" is for everyone, "Mini-4 Voucher Deadline" is not.
_SEMESTER = re.compile(r"^Semester (?:(?:&|and) Mini-\d )?")
# The names on that calendar are as long as "Semester Add, Audit & Tuition Adjustment Drop Deadline", and a day of a week is narrow.
SHORTER = {
    "Add, Audit & Tuition Adjustment Drop Deadline": "add deadline",
    "Pass/No Pass & Withdrawal Deadline": "pass/no pass deadline",
    "Drop Deadline": "drop deadline",
    "Voucher Deadline": "voucher deadline",
    "Faculty Course Evaluations Open": "course evaluations open",
    "Faculty Course Evaluations Close": "course evaluations close",
    "First Day of Classes": "first day of classes",
    "Last Day of Classes": "last day of classes",
    "Classes Begin": "first day of classes",
    "Make Up Final Exams": "make-up exams",
    "Final Exams": "final exams",
    "Reading Day": "reading day",
    "University Closed": "university closed",
    "Deans\u2019 Lists Posted": "dean\u2019s list posted",
    "Registration Opens": "registration opens",
    "Registration": "registration",
}
_WISH = re.compile(r"Enjoy [^.!]*!")
_LONG = re.compile("|".join(map(re.escape, SHORTER)))


def read(today: date) -> list[dict]:
    return parse(fetch(FEED_URL).json())


def parse(feed: dict) -> list[dict]:
    """{"day", "name", "note"}, one for each day of a break."""
    events, total = feed["data"], feed["meta"]["total_results"]
    if len(events) != total:
        raise RuntimeError(f"The feed has {len(events)} of {total} dates")
    # A group that it does not know is an empty feed too.
    if not events:
        raise RuntimeError("There are no dates in the feed")
    found, _ = read_each(events, _date, "academic dates")
    return list({(row["day"], row["name"]): row for row in found if row}.values())


def _date(event: dict) -> dict | None:
    title = html_text(event["title"])
    if event["is_canceled"] or _NOT_FOR_STUDENTS.search(title):
        return None
    day = date.fromisoformat(event["date_iso"][:10])
    return {"day": day, "name": short_name(title), "note": _note(event, title)}


def _note(event: dict, title: str) -> str | None:
    """What it means. "Spring Break; No Classes" says that itself, and its text only "Enjoy your spring break!"."""
    text = _WISH.sub("", " ".join(html_text(event["summary"]).split())).strip()
    if text:
        return text
    rest = title.partition(";")[2].strip()
    return f"{rest.capitalize()}." if rest else None


def short_name(title: str) -> str:
    """ "Spring Break; No Classes" is "Spring Break"."""
    name = _SEMESTER.sub("", title.partition(";")[0].strip())
    name = _LONG.sub(lambda match: SHORTER[match[0]], name)
    return name[0].upper() + name[1:]


def save(db: Session, run: AgentRun, dates: list[dict]) -> None:
    """What is over is no longer in the feed, and stays. So does what is after its last date: it ends about half a year ahead, not always on the same day, and some of its servers are a week behind."""
    days = [row["day"] for row in dates]
    db.execute(
        delete(AcademicDate).where(AcademicDate.day.between(min(days), max(days)))
    )
    db.add_all(AcademicDate(**row) for row in dates)
    db.flush()
