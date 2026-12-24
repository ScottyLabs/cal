"""Parsing shared by the two SASC schedule pages, SI and drop-in tutoring.

Both are one hand-edited table per semester, reused with small changes in
format, so anything that cannot be read is reported and never guessed.
"""

import datetime as dt
import re
from typing import NamedTuple, Optional

import bs4
import requests

DAY = r"(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?"
_TIME = r"(\d{1,2})(?::(\d{2}))?\s*([ap])m?\b"  # "7:30pm", "7pm" or "7:30p"
TIME_RANGE = rf"{_TIME}\s*[-\u2013]\s*{_TIME}"

# The Schedule of Classes letters, which build_rrule_from_parts takes.
_DAY_LETTER = {
    "mon": "M",
    "tues": "T",
    "wednes": "W",
    "thurs": "R",
    "fri": "F",
    "satur": "S",
    "sun": "U",
}
_COURSE = re.compile(r"(\d{2})-(\d{3})\s*-?\s*(.+)")
_SEMESTER = re.compile(r"\b(Fall|Spring) 20(\d{2})\b")
# "All tutoring will begin Tuesday, September 2nd"
_BEGINS = re.compile(r"\bbegins? (\w+day), ([A-Z][a-z]{2})[a-z]*\.? (\d{1,2})")


class Session(NamedTuple):
    course_num: str
    description: str
    day: str
    start_time: dt.time
    end_time: dt.time
    location: str


class Schedule(NamedTuple):
    semester: str  # "Fall_26"
    begins: Optional[dt.date]
    sessions: list[Session]
    unreadable: list[str]


def fetch(url: str, headers: dict) -> bytes:
    res = requests.get(url, headers=headers, timeout=60)
    res.raise_for_status()
    return res.content


def find_table(html, table_id: str):
    """Return (table, semester label, begin date) or raise if there is no schedule."""
    soup = bs4.BeautifulSoup(html, "html.parser")
    table = soup.find("table", id=table_id)
    if table is None:
        raise RuntimeError(
            f"No #{table_id} on the page: SASC has not published a schedule, "
            "or the page changed. Nothing was written."
        )
    caption = " ".join(table.caption.get_text(" ").split()) if table.caption else ""
    semester = _SEMESTER.search(caption)
    if not semester:
        raise RuntimeError(
            f"No semester in the #{table_id} caption {caption!r}. Nothing was written."
        )
    term, yy = semester.groups()
    return table, f"{term}_{yy}", _begin_date(soup, 2000 + int(yy))


def _begin_date(soup, year: int) -> Optional[dt.date]:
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


def parse_course(text: str) -> Optional[tuple[str, str]]:
    """ "15-122 Principles of..." -> ("15122", "Principles of...")"""
    m = _COURSE.fullmatch(text)
    return (m[1] + m[2], m[3]) if m else None


def parse_day(text: str) -> Optional[str]:
    m = re.match(DAY, text, re.IGNORECASE)
    return _DAY_LETTER[m[1].lower()] if m else None


def parse_time_range(text: str) -> Optional[tuple[dt.time, dt.time]]:
    m = re.search(TIME_RANGE, text, re.IGNORECASE)
    if not m:
        return None
    start, end = (
        dt.datetime.strptime(f"{h}:{mm or '00'}{ap}m", "%I:%M%p").time()
        for h, mm, ap in (m.groups()[:3], m.groups()[3:])
    )
    return (start, end) if start < end else None
