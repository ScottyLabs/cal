"""Reads the office hours on the web page of a course, as if the page were a calendar.

Some courses write them out, and others show a Google calendar. The AI finds them on the page, once for each version of its text. A calendar that it finds is then read like any other.
"""

import base64
import binascii
import hashlib
import re
from datetime import date, datetime, time, timedelta
from urllib.parse import parse_qs, unquote, urlsplit

from bs4 import BeautifulSoup

from app.errors.ical import ICalFetchError
from app.services import ai, ical
from app.services.ical import Entry, Feed
from app.services.save_events import WEEKDAYS, Repeats, in_order
from app.utils.date import DEFAULT_TZ
from scraper.semester import get_academic_calendar, upcoming_term

TITLE = "Office hours"
DAY_NAMES = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
MAX_TEXT = 60_000
MAX_HOURS = 60
CLOCK = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
IS_HELP = re.compile(r"office\s*hour|\bOHs?\b|tutor|review", re.IGNORECASE)
GOOGLE = re.compile(r"/calendar/ical/([^/]+)/public/")

TASK = """You read the web page of a course at Carnegie Mellon University and list its weekly office hours for a calendar.
Only list office hours that the page gives a day and a time for, and never guess. Leave out lectures, recitations, those by appointment, and those of one date only.
Office hours at the same time and place on several days are one item, and so are those of several people.
[calendar 1] stands for a Google calendar that the page shows or links to there. List the numbers of those that hold the office hours."""


def _text(description: str) -> dict:
    return {"type": "string", "description": description}


def _object(fields: dict) -> dict:
    return {
        "type": "object",
        "properties": fields,
        "required": list(fields),
        "additionalProperties": False,
    }


SCHEMA = _object(
    {
        "semester": _text(
            'The semester of the page, like "Fall 2026". Empty if it does not say'
        ),
        "office_hours": {
            "type": "array",
            "items": _object(
                {
                    "days": {
                        "type": "array",
                        "items": {"type": "string", "enum": list(WEEKDAYS)},
                    },
                    "start_time": _text("HH:MM on a 24-hour clock"),
                    "end_time": _text("HH:MM on a 24-hour clock"),
                    "location": _text(
                        "Room, link or other place. Empty if it does not say"
                    ),
                    "people": _text(
                        "Who holds them, as on the page. Empty if it does not say"
                    ),
                }
            ),
        },
        "calendars": {"type": "array", "items": {"type": "integer"}},
    }
)


class OtherSemester(ICalFetchError):
    def __init__(self, semester: str):
        self.semester = semester
        super().__init__(
            f"This page still shows {semester}. Its office hours will appear once it's updated."
        )


class Doubtful(ICalFetchError):
    """The AI found much less than the last time. `page` is what to pass as `known` for the next reading, which decides."""

    def __init__(self, page: dict):
        self.page = page
        super().__init__(
            "Most of the office hours on this page are gone. We'll check again in a few hours."
        )


def read(
    html: str, known: dict | None = None, is_checked: bool = True
) -> tuple[Feed, dict]:
    """The office hours, and what to pass as `known` the next time. Unless a person has checked them, the page has to say that they are of this semester. When it does not say it, they are only of the one in which they were checked."""
    before = known or {}
    text, calendars = _simplify(html)
    version = hashlib.sha256(f"{text}\n{calendars}".encode()).hexdigest()
    if not known or known.get("version") != version:
        try:
            answer = ai.ask(TASK, [{"type": "text", "text": text}], SCHEMA)
        except ai.Unavailable as error:
            raise ICalFetchError(
                "Couldn't read this page. Try again in a few minutes."
            ) from error
        known = {"version": version, "answer": answer}

    answer = known["answer"]
    term = upcoming_term(datetime.now(DEFAULT_TZ).date())
    semester = str(answer.get("semester") or "").strip()
    if not semester and not is_checked:
        raise ICalFetchError("This page doesn't say which semester it's for.")
    if semester and not _is_same_term(semester, term):
        raise OtherSemester(semester)
    entries = _written(answer.get("office_hours"), term)
    if before:
        last = _written(before["answer"].get("office_hours"), term)
        last_term = before.get("term", term)
        if not semester and term != last_term and entries and _same(entries, last):
            raise ICalFetchError(
                f"This page hasn't changed since {last_term}. If its office hours are still right, link it again."
            )
        is_less = term == last_term and 2 * len(entries) < len(last)
        if is_less and before.get("doubted") != version:
            raise Doubtful({**before, "doubted": version})
    lines = tuple(_line(entry) for entry in entries)
    for number in dict.fromkeys(_list(answer.get("calendars"))):
        if isinstance(number, int) and 0 < number <= len(calendars):
            entries += _in_calendar(calendars[number - 1])
    if not entries:
        raise ICalFetchError(
            "Couldn't find office hours on this page. If they're on another page, link that one."
        )
    known = {"version": version, "answer": answer, "term": term}
    return Feed(f"{TITLE}, {term}", entries, set(), set(), lines), known


def _same(some: list[Entry], others: list[Entry]) -> bool:
    """Whether they are at the same times. The AI can write a place in another way."""
    times, other_times = (
        {(entry.repeats, entry.fields["end_datetime"]) for entry in entries}
        for entries in (some, others)
    )
    return times == other_times


def _list(value) -> list:
    return value if isinstance(value, list) else []


def _is_same_term(semester: str, term: str) -> bool:
    """ "Spring '27" and "S27" are "Spring 2027"."""
    season, year = term.split(" ")
    written = re.fullmatch(r"([a-z]+)\W*(?:20)?(\d\d)", semester.lower())
    return bool(
        written
        and written[2] == year[-2:]
        and written[1] in (season.lower(), season[0].lower())
    )


# ---- The page


def _simplify(html: str) -> tuple[str, list[str]]:
    """Its text, with "[calendar 1]" where it has a Google calendar, and the ids of those."""
    soup = BeautifulSoup(html, "html.parser")
    calendars: list[str] = []
    for tag in soup.find_all(["iframe", "a"]):
        marks = []
        for calendar in _calendars_of(str(tag.get("src") or tag.get("href") or "")):
            if calendar not in calendars:
                calendars.append(calendar)
            marks.append(f" [calendar {calendars.index(calendar) + 1}] ")
        tag.append("".join(marks))
    for tag in soup(["script", "style", "noscript", "svg"]):
        tag.decompose()
    # The cells of a table stay on a line, where a day belongs to its time.
    for tag in soup(["td", "th"]):
        tag.append(" | ")
    for tag in soup(["tr", "p", "div", "li", "br", "h1", "h2", "h3", "h4", "h5"]):
        tag.append("\n")
    lines = (re.sub(r"\s+", " ", line).strip() for line in soup.get_text().split("\n"))
    return "\n".join(filter(None, lines))[:MAX_TEXT], calendars


def _calendars_of(url: str) -> list[str]:
    link = urlsplit(url)
    if link.hostname not in ("calendar.google.com", "www.google.com"):
        return []
    if feed := GOOGLE.search(link.path):
        return [unquote(feed[1])]
    query = parse_qs(link.query)
    return [_decoded(value) for name in ("src", "cid") for value in query.get(name, [])]


def _decoded(calendar: str) -> str:
    """Newer links have the id in base64."""
    if "@" in calendar:
        return calendar
    try:
        return base64.b64decode(calendar + "=" * (-len(calendar) % 4)).decode()
    except (binascii.Error, UnicodeDecodeError):
        return calendar


# ---- The office hours


def _written(hours, term: str) -> list[Entry]:
    entries = {}
    for item in _list(hours)[:MAX_HOURS]:
        entry = _weekly(item, term) if isinstance(item, dict) else None
        if entry:
            entries.setdefault(entry.uid, entry)
    # From Monday on, as people read them.
    return sorted(
        entries.values(),
        key=lambda entry: (
            WEEKDAYS.index(entry.repeats.by_day[0]) if entry.repeats else 0,
            entry.fields["start_datetime"].time(),
        ),
    )


def _weekly(item: dict, term: str) -> Entry | None:
    """Every week of the term, without the days that have no classes."""
    days = in_order(day for day in _list(item.get("days")) if day in WEEKDAYS)
    times = [str(item.get(name) or "") for name in ("start_time", "end_time")]
    if not days or not all(CLOCK.fullmatch(text) for text in times):
        return None
    start, end = (time.fromisoformat(text) for text in times)
    calendar = get_academic_calendar(term.replace(" 20", "_"))
    first = calendar.first_day
    while WEEKDAYS[first.weekday()] not in days:
        first += timedelta(days=1)

    def at(day: date, clock: time) -> datetime:
        return datetime.combine(day, clock, tzinfo=DEFAULT_TZ)

    location = str(item.get("location") or "").strip()[:200]
    people = str(item.get("people") or "").strip()[:500]
    fields = {
        "title": TITLE,
        "description": people and f"With {people}" or None,
        "location": location,
        "start_datetime": at(first, start),
        # Some go on past midnight.
        "end_datetime": at(first + timedelta(days=end <= start), end),
        "is_all_day": False,
        "event_timezone": DEFAULT_TZ.key,
    }
    repeats = Repeats(
        at(first, start),
        by_day=days,
        until=at(calendar.last_day, time(23, 59, 59)),
        skip=frozenset(at(day, start) for day in calendar.days_off("", start)),
    )
    uid = f"{term} {','.join(days)} {'-'.join(times)} {location}"
    return Entry(uid, fields, repeats)


def _line(entry: Entry) -> str:
    """ "Mon, Wed 6 - 9 PM, GHC 6501" """
    fields, repeats = entry.fields, entry.repeats
    days = ", ".join(
        DAY_NAMES[WEEKDAYS.index(day)] for day in (repeats.by_day if repeats else ())
    )
    start, end = (
        f"{fields[name]:%I:%M %p}".lstrip("0").replace(":00", "")
        for name in ("start_datetime", "end_datetime")
    )
    if start[-2:] == end[-2:]:
        start = start[:-3]
    return ", ".join(filter(None, [f"{days} {start} - {end}", fields["location"]]))


def _in_calendar(calendar: str) -> list[Entry]:
    """Those of a calendar that the page shows. It can also have other things in it, or only the names of people."""
    address = "https://calendar.google.com/calendar/ical/{}/public/basic.ics"
    entries = ical.read(ical.fetch(address.format(calendar)).text).entries
    help_only = [entry for entry in entries if IS_HELP.search(entry.fields["title"])]
    return [
        entry if entry in help_only else _named(entry) for entry in help_only or entries
    ]


def _named(entry: Entry) -> Entry:
    """What a calendar of only office hours has as a title is who holds them."""
    fields = entry.fields
    about = "\n".join(filter(None, [f"With {fields['title']}", fields["description"]]))
    return entry._replace(fields={**fields, "title": TITLE, "description": about})
