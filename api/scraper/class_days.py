"""The first and last day of classes, minis and breaks of each semester, from the calendars that the campuses post.

Pittsburgh has two. That of https://events.cmu.edu is right, but has a year only from a few weeks before it begins. The table of the HUB has the next two years, and stays as it is when a break moves.
Doha and Kigali post a PDF with a line for each date. It also counts the Mondays, Tuesdays and so on of each mini, so a date that is missing or was read wrong shows.
"""

import io
import logging
import re
import zipfile
from collections import Counter, defaultdict
from collections.abc import Iterator
from dataclasses import asdict, replace
from datetime import date, datetime, timedelta
from typing import NamedTuple
from urllib.parse import urljoin

from bs4 import BeautifulSoup
from pypdf import PdfReader
from sqlalchemy.orm import Session

from app.models.models import AgentRun, ClassDays
from scraper.semester import (
    DOHA,
    KIGALI,
    PITTSBURGH,
    TYPED_IN,
    AcademicCalendar,
    calendars,
    days_between,
    forget,
    in_order,
    label_of,
)
from scraper.university import html_text
from scraper.web import fetch

log = logging.getLogger(__name__)

FEED = (
    "https://events.cmu.edu/live/json/events/group/Academic%20Calendar"
    "/start_date/{}-07-01/end_date/{}-06-30/paginate/1000/response_fields/summary"
)
HUB = "https://www.cmu.edu/hub/calendar/"
# The pages that link to the PDFs, whose own addresses change every year.
PAGES = {
    DOHA: "https://www.qatar.cmu.edu/my-cmuq/academic-calendar/",
    KIGALI: "https://www.africa.engineering.cmu.edu/academics/academic-calendar.html",
}
_PDF = re.compile(r'href="([^"]*academic-calendar(?!-grid|-view)[^"]*\.pdf)"', re.I)
_TABLE = re.compile(r'href="([^"]*class-meeting-days[^"]*\.xlsx)"', re.I)

_FIRST = re.compile(r"(Semester & Mini-[13] Classes Begin|First Day of Class)", re.I)
_LAST = re.compile(r"(Semester & Mini-[24] )?Last Day of Classes", re.I)
_MINI_ENDS = re.compile(r"(Mini-[13] Last Day of|Last Day of Mini-[13]) Classes", re.I)
_MINI_BEGINS = re.compile(
    r"(Classes Resume/)?(Mini-[24] Classes Begin|First Day of Mini-[24] Classes)", re.I
)
# Of the last two the PDFs do not say that there are no classes, but count them so.
_OFF = re.compile(
    r"No Classes|(Fall|Spring) Break|National Sports Day|Eid al-Fitr", re.I
)
_MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec"
# "October 11-15 Sun-Thu Fall Break; No Classes", "Feb 26-March 2 Sun-Thu Spring Break; No Classes"
_LINE = re.compile(
    rf"({_MONTHS})[a-z]* (\d+)(?: ?- *(?:({_MONTHS})[a-z]* )?(\d+))? [A-Z][A-Za-z-]* (.+)"
)
# "Mini-1:  (S-6, M-6, T-7, W-7, Th-7) Total = 33"
_MINI = re.compile(r"Mini-([1-4]): *\((.*?)\)")
_WEEKDAYS = {"M": 0, "T": 1, "W": 2, "Th": 3, "F": 4, "S": 6}


class Refused(Exception):
    """These dates cannot be right."""


class Posted(NamedTuple):
    """What a campus posts about a semester."""

    # The days, and what it says about them.
    entries: list[tuple[date, str]]
    # Pittsburgh: the days with classes in the table of the HUB.
    meets: list[date] = []
    # The others: how many Mondays (0), Tuesdays and so on each of the two minis has.
    minis: list[dict[int, int]] = []


# The campus, and its calendar of each semester.
Found = tuple[str, dict[str, AcademicCalendar]]


def read(today: date) -> Iterator[Found]:
    """One campus after the other, so that a site that is away keeps only its own dates from being saved."""
    year = today.year - (today.month < 7)
    feed = fetch(FEED.format(year, year + 2)).json()
    tables = [fetch(link).content for link in _links(HUB, _TABLE)]
    yield check(PITTSBURGH, parse_pittsburgh(feed, tables), today)
    for campus, page in PAGES.items():
        posted = {}
        for link in _links(page, _PDF):
            pdf = PdfReader(io.BytesIO(fetch(link).content))
            posted |= parse_pdf("\n".join(p.extract_text() for p in pdf.pages))
        yield check(campus, posted, today)


def _links(page: str, pattern: re.Pattern) -> list[str]:
    """Kigali once linked the PDF of Pittsburgh too."""
    found = (urljoin(page, link) for link in pattern.findall(fetch(page).text))
    site = urljoin(page, "/")
    links = [link for link in dict.fromkeys(found) if link.startswith(site)]
    if not links:
        raise RuntimeError(f"There is no calendar on {page}")
    return links


def parse_pittsburgh(feed: dict, tables: list[bytes]) -> dict[str, Posted]:
    entries = defaultdict(list)
    for event in feed["data"]:
        if not event["is_canceled"]:
            day = date.fromisoformat(event["date_iso"][:10])
            text = f"{html_text(event['title'])} {html_text(event['summary'])}"
            entries[label_of(day)].append((day, text))
    meets = {label: days for table in tables for label, days in _table(table).items()}
    return {
        label: Posted(entries[label], meets.get(label, []))
        for label in entries.keys() | meets.keys()
    }


def _table(xlsx: bytes) -> dict[str, list[date]]:
    """The days with classes. Fall and spring have three columns each: the weekday, the date and "Y" or "No"."""
    with zipfile.ZipFile(io.BytesIO(xlsx)) as file:
        strings, sheet = (
            # Without "<?xml ... ?>", which this parser warns about.
            BeautifulSoup(
                file.read(f"xl/{name}.xml").partition(b"?>")[2], "html.parser"
            )
            for name in ("sharedStrings", "worksheets/sheet1")
        )
    texts = [item.text for item in strings("si")]
    found = defaultdict(list)
    for row in sheet("row"):
        cells = {}
        for cell in row("c"):
            if cell.v:
                column = str(cell["r"]).rstrip("0123456789")
                is_text = cell.get("t") == "s"
                cells[column] = texts[int(cell.v.text)] if is_text else cell.v.text
        for day, meets in (("B", "C"), ("F", "G")):
            day, meets = cells.get(day, ""), cells.get(meets, "")
            if day.isdigit() and meets == "Y":
                # Excel counts the days from here.
                day = date(1899, 12, 30) + timedelta(int(day))
                found[label_of(day)].append(day)
    return found


def parse_pdf(text: str) -> dict[str, Posted]:
    years = re.search(r"20(\d\d)-(?:20)?(\d\d)", text)
    if not years:
        raise RuntimeError("The PDF does not say of which year it is")

    def day_of(month: str, day: str) -> date:
        number = datetime.strptime(month, "%b").month
        return date(2000 + int(years[1 if number > 6 else 2]), number, int(day))

    entries = defaultdict(list)
    for line in text.splitlines():
        match = _LINE.match(" ".join(line.split()))
        if not match or "Pittsburgh" in match[5] and "Rwanda" not in match[5]:
            continue
        month, day, last_month, last_day, what = match.groups()
        first = day_of(month, day)
        last = day_of(last_month or month, last_day or day)
        entries[label_of(first)] += [(day, what) for day in days_between(first, last)]
    minis = {
        int(number): {
            _WEEKDAYS[day]: int(count)
            for day, count in re.findall(r"([A-Z]h?)-(\d+)", counts)
        }
        for number, counts in _MINI.findall(text)
    }
    if minis.keys() != {1, 2, 3, 4}:
        raise RuntimeError("The PDF does not say how many days its minis have")
    fall, spring = f"Fall_{years[1]}", f"Spring_{years[2]}"
    return {
        fall: Posted(entries[fall], minis=[minis[1], minis[2]]),
        spring: Posted(entries[spring], minis=[minis[3], minis[4]]),
    }


def check(campus: str, posted: dict[str, Posted], today: date) -> Found:
    """The semesters that are not over and can be right. Of the others we keep what we have."""
    known = {
        label: campuses[campus]
        for label, campuses in calendars().items()
        if campus in campuses
    }
    found = {}
    for label in sorted(posted, key=in_order):
        is_past = in_order(label) < in_order(label_of(today))
        if is_past or campus in TYPED_IN.get(label, {}):
            continue
        season, year = label.split("_")
        try:
            calendar = calendar_of(campus, posted[label])
            _compare(calendar, known.get(f"{season}_{int(year) - 1}"))
        except Refused as error:
            log.error("Class days of %s in %s: %s", label, campus, error)
        else:
            known[label] = found[label] = calendar
    return campus, found


def calendar_of(campus: str, posted: Posted) -> AcademicCalendar:
    weekend = (4, 5) if campus == DOHA else (5, 6)
    # Pittsburgh posts the dates later than the table.
    is_listed = any(_FIRST.match(text) for _, text in posted.entries)
    calendar = (
        _from_entries(posted.entries, weekend)
        if is_listed or not posted.meets
        else _from_table(posted.meets)
    )
    first, mini_ends = calendar.first_day, calendar.early_mini_end
    mini_begins, last = calendar.late_mini_start, calendar.last_day
    for begins, ends in ((first, mini_ends), (mini_begins, last)):
        if not 40 <= (ends - begins).days <= 56:
            raise Refused(f"a mini from {begins} to {ends}")
    if not 3 <= (mini_begins - mini_ends).days <= 10:
        raise Refused(f"nothing from {mini_ends} to {mini_begins}")

    off = calendar.no_class | calendar.no_daytime_class
    meets = [
        day
        for day in sorted(days_between(first, last))
        if day not in off and day.weekday() not in weekend
    ]
    if posted.meets and len(meets) != len(posted.meets):
        raise Refused(f"{len(meets)} days, and {len(posted.meets)} in the table")
    minis = ([d for d in meets if d <= mini_ends], [d for d in meets if d > mini_ends])
    for days, expected in zip(minis, posted.minis):
        count = Counter(day.weekday() for day in days)
        if count != expected:
            raise Refused(
                f"from {days[0]} to {days[-1]} there are {dict(count)} days, and should be {expected}, where 0 is Monday"
            )
    if campus == PITTSBURGH:
        return replace(calendar, heinz_no_class=frozenset({mini_ends}))
    return calendar


def _compare(calendar: AcademicCalendar, before: AcademicCalendar | None) -> None:
    """A year is 52 weeks and a day, and a semester begins and ends on the same weekday."""
    for name in ("first_day", "last_day") if before else ():
        day, was = getattr(calendar, name), getattr(before, name)
        if abs((day - was).days - 364) > 10:
            raise Refused(f"{name} is {day}, and was {was} the year before")


def _from_entries(
    entries: list[tuple[date, str]], weekend: tuple[int, int]
) -> AcademicCalendar:
    def day(pattern: re.Pattern, after: date = date.min) -> date:
        days = [day for day, text in entries if day > after and pattern.match(text)]
        if not days:
            raise Refused(f"nothing says {pattern.pattern}")
        return min(days)

    # Those of the summer come later.
    first = day(_FIRST)
    last = day(_LAST, first)
    off = {d for d, text in entries if first <= d <= last and _OFF.search(text)}
    evening = {
        d for d, text in entries if d in off and "evening classes" in text.lower()
    }
    return AcademicCalendar(
        first_day=first,
        last_day=last,
        early_mini_end=day(_MINI_ENDS, first),
        late_mini_start=day(_MINI_BEGINS, first),
        no_class=_with_weekends(off - evening, weekend),
        no_daytime_class=frozenset(evening),
    )


def _from_table(meets: list[date]) -> AcademicCalendar:
    """The table does not name the days. The minis are the two sides of the one week that is off, and evening classes meet on election day."""
    first, last = min(meets), max(meets)
    off = {d for d in days_between(first, last) if d.weekday() < 5} - set(meets)
    weeks = [
        d
        for d in off
        if d.weekday() == 0 and set(days_between(d, d + timedelta(4))) <= off
    ]
    if len(weeks) != 1:
        raise Refused(f"{len(weeks)} weeks without classes")
    election = {
        d for d in off if d.month == 11 and d.weekday() == 1 and 2 <= d.day <= 8
    }
    return AcademicCalendar(
        first_day=first,
        last_day=last,
        early_mini_end=max(d for d in meets if d < weeks[0]),
        late_mini_start=min(d for d in meets if d > weeks[0]),
        no_class=_with_weekends(off - election, (5, 6)),
        no_daytime_class=frozenset(election),
    )


def _with_weekends(off: set[date], weekend: tuple[int, int]) -> frozenset[date]:
    """A break of several days runs through the weekend before classes resume."""
    days = {day for day in off if day.weekday() not in weekend}
    ends = {
        day
        for day in days
        if day - timedelta(1) in days and (day + timedelta(1)).weekday() == weekend[0]
    }
    return frozenset(days | {day + timedelta(n) for day in ends for n in (1, 2)})


def save(db: Session, run: AgentRun, found: Found) -> None:
    campus, by_semester = found
    for label, calendar in by_semester.items():
        values = {
            name: sorted(value) if isinstance(value, frozenset) else value
            for name, value in asdict(calendar).items()
        }
        db.merge(ClassDays(semester=label, campus=campus, **values))
    db.flush()
    run.count(found=len(by_semester))
    forget()
