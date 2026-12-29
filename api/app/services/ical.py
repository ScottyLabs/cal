"""Reads a calendar from its link, as Google, Outlook and Apple publish it."""

import logging
import math
import re
from datetime import date, datetime, time, timedelta, timezone
from itertools import islice, takewhile
from time import thread_time
from typing import Any, NamedTuple
from zoneinfo import ZoneInfo

from dateutil.rrule import rrulestr
from icalendar import Calendar
from icalendar import Event as Component
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors.ical import ICalFetchError
from app.models.dates import WEEKDAYS
from app.models.enums import FrequencyType
from app.models.event_occurrence import HORIZON
from app.models.models import CalendarSource, Event, EventOccurrence
from app.services.public_page import (
    Page,
    TooLarge,
    TooSlow,
    Unreachable,
    get_public,
)
from app.services.save_events import Change, Listing, Repeats, in_order, sync
from app.utils.date import DEFAULT_TZ, TIMEZONES, infer_semester_from_datetime
from app.utils.text import (
    clean,
    has_free_food,
    is_called_off,
    meeting_link,
    without_meeting,
)

log = logging.getLogger(__name__)

# What was over before this is not worth showing.
RECENT = timedelta(days=365)
# Each date of an event is stored, so of one that began longer ago only the recent ones are.
MAX_AGE = timedelta(days=5 * 365)
SECRET_LINK_MESSAGE = "This is a secret link that gives access to a private calendar. Make the calendar public and use its public link."
MAX_COUNT = 1000
# A calendar can be from anyone, and one that takes long to read keeps everyone waiting. 2,000 events take half a second.
MAX_EVENTS = 5000
MAX_TEXT = 10_000
MAX_SECONDS = 10
TOO_LARGE_MESSAGE = "This calendar is too large to import."
# As many days as the oldest event can have.
MAX_DATES = 40 * 366
# The parts of a rule that Repeats has, and all that are read.
SIMPLE_RULE = {
    *("FREQ", "INTERVAL", "COUNT", "UNTIL", "WKST"),
    *("BYDAY", "BYMONTH", "BYMONTHDAY"),
}
LONGEST = {
    "DAILY": timedelta(days=1),
    "WEEKLY": timedelta(days=7),
    "MONTHLY": timedelta(days=31),
    "YEARLY": timedelta(days=366),
}
RULE = SIMPLE_RULE | {"BYSETPOS", "BYWEEKNO", "BYYEARDAY"}


class Entry(NamedTuple):
    """An event of the calendar, with everything but where it goes."""

    uid: str
    fields: dict
    repeats: Repeats | None
    # Its page, if it has one.
    url: str = ""
    # The calendar says that it does not happen, or that these dates of it do not.
    is_canceled: bool = False
    canceled: frozenset[datetime] = frozenset()


class Feed(NamedTuple):
    name: str
    entries: list[Entry]
    # The UIDs of events that are over for long, and of those that could not be read.
    too_old: set[str]
    unreadable: set[str]
    # What to check before linking it, when the titles do not say enough.
    lines: tuple[str, ...] = ()


def is_secret_google_link(url: str) -> bool:
    return bool(re.search(r"calendar\.google\.com/.*/private-", url))


# ---- Getting it


def fetch(url: str) -> Page:
    """What is behind a link, or an ICalFetchError that says to a person why not."""
    try:
        page = get_public(re.sub(r"^webcal://", "https://", url.strip()))
    except TooSlow:
        raise ICalFetchError(
            "The calendar's website took too long to respond. Try again in a few minutes."
        ) from None
    except TooLarge:
        raise ICalFetchError(TOO_LARGE_MESSAGE) from None
    except Unreachable:
        raise ICalFetchError("Couldn't reach this link. Check it for typos.") from None
    if page.status in (401, 403, 404):
        raise ICalFetchError(
            'This calendar is private or the link is wrong. In Google Calendar settings, turn on "Make available to public".'
        )
    if page.status >= 400:
        raise ICalFetchError(
            "The calendar's website isn't responding. Try again in a few minutes."
        )
    return page


# ---- Reading it


def read(text: str) -> Feed:
    if text.count("BEGIN:VEVENT") > MAX_EVENTS:
        raise ICalFetchError(TOO_LARGE_MESSAGE)
    # Of this thread alone, so that a busy server refuses nothing.
    began = thread_time()
    try:
        calendar = Calendar.from_ical(text)
    except (ValueError, IndexError, KeyError):
        raise ICalFetchError("This link isn't a calendar.") from None
    zone = _zone_of(calendar)
    by_uid = {}
    for component in calendar.walk("VEVENT"):
        if uid := _text(component, "UID"):
            by_uid.setdefault(uid, []).append(component)

    feed = Feed(_text(calendar, "X-WR-CALNAME"), [], set(), set())
    for uid, components in by_uid.items():
        if thread_time() - began > MAX_SECONDS:
            raise ICalFetchError(TOO_LARGE_MESSAGE)
        try:
            entry = _read_event(uid, components, zone)
        except (AttributeError, KeyError, TypeError, ValueError) as error:
            log.warning("Could not read the event %s: %s", uid, error)
            feed.unreadable.add(uid)
            continue
        if not entry:
            continue
        if _is_over(entry):
            feed.too_old.add(uid)
        else:
            feed.entries.append(entry)
    return feed


def _text(component, key: str) -> str:
    return str(component.get(key) or "")[:MAX_TEXT].strip()


def _value(component, key: str) -> Any:
    """A date, a time on a date or a duration."""
    return component[key].dt


def _zone_of(calendar: Calendar) -> ZoneInfo:
    """That of the whole calendar, which times without one are in."""
    names = [calendar.get("X-WR-TIMEZONE")]
    names += [zone.get("TZID") for zone in calendar.walk("VTIMEZONE")]
    for name in map(str, filter(None, names)):
        if name in TIMEZONES:
            return ZoneInfo(name)
    return DEFAULT_TZ


def _at(value: date | datetime, zone: ZoneInfo) -> datetime:
    """A whole day starts at midnight."""
    if not isinstance(value, datetime):
        return datetime.combine(value, time(), tzinfo=zone)
    return value if value.tzinfo else value.replace(tzinfo=zone)


def _start_and_end(component: Component, zone: ZoneInfo) -> tuple[datetime, datetime]:
    first = _value(component, "DTSTART")
    start = _at(first, zone)
    if "DTEND" in component:
        end = _at(_value(component, "DTEND"), zone)
    elif "DURATION" in component:
        end = start + _value(component, "DURATION")
    else:
        end = start if isinstance(first, datetime) else start + timedelta(days=1)
    return start, max(start, end)


def _dates(component: Component, key: str, zone: ZoneInfo) -> frozenset[datetime]:
    """Those in EXDATE or RDATE, which can be there several times with several dates each."""
    lists = component.get(key) or []
    values = [
        item.dt
        for each in (lists if isinstance(lists, list) else [lists])
        for item in each.dts
    ]
    # A period has its start first.
    return frozenset(
        _at(value[0] if isinstance(value, tuple) else value, zone) for value in values
    )


def _is_cancelled(component: Component) -> bool:
    is_marked = _text(component, "STATUS").upper() == "CANCELLED"
    return is_marked or is_called_off(_text(component, "SUMMARY"))


def _read_event(uid: str, components: list[Component], zone: ZoneInfo) -> Entry | None:
    """An event is one component, and one more for each date of it that was changed."""
    bases = [c for c in components if "RECURRENCE-ID" not in c]
    is_canceled = bool(bases) and all(map(_is_cancelled, bases))
    if not is_canceled:
        bases = [c for c in bases if not _is_cancelled(c)]
    if not bases or _text(bases[0], "CLASS").upper() in ("PRIVATE", "CONFIDENTIAL"):
        return None
    base = next((c for c in bases if "RRULE" in c), bases[0])

    # The clock that the event is on decides when it is after the clocks change.
    own = getattr(getattr(_value(base, "DTSTART"), "tzinfo", None), "key", None)
    if own in TIMEZONES - {"UTC", "GMT", "Etc/UTC", "Etc/GMT"}:
        zone = ZoneInfo(own)
    start, end = _start_and_end(base, zone)
    place, about = _text(base, "LOCATION"), _text(base, "DESCRIPTION")
    fields = {
        "title": _text(base, "SUMMARY") or "Untitled event",
        "description": clean(about),
        "location": without_meeting(place),
        "meeting_url": meeting_link(place, about),
        "start_datetime": start,
        "end_datetime": end,
        "is_all_day": not isinstance(_value(base, "DTSTART"), datetime),
        "event_timezone": zone.key,
    }
    changed = [c for c in components if "RECURRENCE-ID" in c]
    repeats = _read_repeats(base, changed, start, zone)
    canceled = frozenset(
        _at(_value(c, "RECURRENCE-ID"), zone) for c in changed if _is_cancelled(c)
    )
    return Entry(uid, fields, repeats, _text(base, "URL"), is_canceled, canceled)


def _read_repeats(
    base: Component, changed: list[Component], start: datetime, zone: ZoneInfo
) -> Repeats | None:
    rule, extra = base.get("RRULE"), _dates(base, "RDATE", zone)
    if not rule and not extra:
        return None
    skip = _dates(base, "EXDATE", zone)
    skip |= {_at(_value(c, "RECURRENCE-ID"), zone) for c in changed if _is_cancelled(c)}
    repeats = Repeats(
        start,
        skip=skip,
        extra=extra,
        changes=frozenset(
            _read_change(c, zone) for c in changed if not _is_cancelled(c)
        ),
    )
    if not rule:
        return repeats._replace(frequency=None, extra=extra | {start})
    if isinstance(rule, list):
        raise ValueError("it has several rules")

    until = rule.get("UNTIL", [None])[0]
    if until and not isinstance(until, datetime):
        # That day is still in it.
        until = datetime.combine(until, time(23, 59, 59), tzinfo=zone)
    until = until and _at(until, zone)
    [frequency] = rule["FREQ"]
    if frequency not in FrequencyType.__members__ or not rule.keys() <= RULE:
        raise ValueError(f"it repeats in a way we do not have: {rule.to_ical()}")
    if rule.get("INTERVAL", [1])[0] < 1:
        raise ValueError("it repeats every 0 weeks")
    count = rule.get("COUNT", [None])[0]
    by_day = in_order(str(day) for day in rule.get("BYDAY", []))
    days = {WEEKDAYS[start.astimezone(zone).weekday()], *by_day}
    # Our weeks start on Monday, those of Google on Sunday. To "every two weeks" that only matters on Sundays and other days.
    week_start = rule.get("WKST", ["MO"])[0]
    same_weeks = week_start == "MO" or (
        week_start == "SU" and ("SU" not in days or len(days) == 1)
    )
    now = datetime.now(timezone.utc)
    dates = rrulestr(
        re.sub(r";?UNTIL=[^;]*", "", rule.to_ical().decode()),
        dtstart=start.astimezone(zone),
    )
    if next(iter(dates), None) is None:
        # Like every February 30. Looking for one takes seconds, so nobody does it again.
        return repeats._replace(frequency=None, extra=extra | {start})
    if (
        rule.keys() <= SIMPLE_RULE
        and all(len(rule.get(key, [])) < 2 for key in ("BYMONTH", "BYMONTHDAY"))
        and start > now - MAX_AGE
        and (count or 0) <= MAX_COUNT
        and (rule.get("INTERVAL", [1])[0] == 1 or same_weeks)
    ):
        return repeats._replace(
            frequency=frequency,
            interval=rule.get("INTERVAL", [1])[0],
            count=count,
            until=until,
            by_day=by_day,
            by_month=int(rule["BYMONTH"][0]) if "BYMONTH" in rule else None,
            by_month_day=rule.get("BYMONTHDAY", [None])[0],
        )

    # Something else, like the last weekday of a month: its dates one by one. The calendar is read again long before they run out.
    last = min(until or now + HORIZON, now + HORIZON)
    coming = {
        day
        for day in islice(takewhile(lambda day: day <= last, dates), MAX_DATES)
        if day > now - RECENT
    }
    coming = coming or {start}
    return repeats._replace(start=min(coming), frequency=None, extra=extra | coming)


def _read_change(component: Component, zone: ZoneInfo) -> Change:
    start, end = _start_and_end(component, zone)
    # It lists all of its fields, so one that is missing is empty, not the same as the series.
    return Change(
        _at(_value(component, "RECURRENCE-ID"), zone),
        start,
        end,
        _text(component, "SUMMARY") or None,
        clean(_text(component, "DESCRIPTION")) or "",
        without_meeting(_text(component, "LOCATION")),
    )


def _is_over(entry: Entry) -> bool:
    repeats, limit = entry.repeats, datetime.now(timezone.utc) - RECENT
    if not repeats:
        return entry.fields["end_datetime"] < limit
    if any(day >= limit for day in repeats.extra):
        return False
    if not repeats.frequency:
        return True
    if repeats.count:
        # With several days a week it is over sooner.
        length = LONGEST[repeats.frequency] * repeats.interval * (repeats.count - 1)
        return repeats.start + length < limit
    return repeats.until is not None and repeats.until < limit


def preview(feed: Feed) -> dict:
    """What linking it would add: events, those left out as too old, and a few titles, latest first."""
    latest = sorted(
        (entry.fields for entry in feed.entries if not entry.is_canceled),
        key=lambda fields: fields["start_datetime"],
        reverse=True,
    )
    return {
        "name": feed.name,
        "events": len(latest),
        "too_old": len(feed.too_old),
        "unreadable": len(feed.unreadable),
        "lines": feed.lines,
        "titles": list(dict.fromkeys(fields["title"] for fields in latest))[:3],
    }


# ---- Saving it

_FROM_PAGE = re.compile(r"((?:Fall|Spring) \d{4}) (?:MO|TU|WE|TH|FR|SA|SU)\b")


def term_of(uid: str | None) -> str | None:
    """ "Spring 2027" for office hours that course_page.py read from the text of a page, and nothing for what has a calendar of its own."""
    match = _FROM_PAGE.match(uid or "")
    return match and match[1]


def _is_over_by_now(row: Event) -> bool:
    ends = [rule.until for rule in row.recurrence_rules if rule.until]
    return bool(ends) and max(ends) < datetime.now(timezone.utc)


def lacks_most(db: Session, source: CalendarSource, feed: Feed) -> bool:
    """Whether less than half of what it had to come is still in it."""
    coming = set(
        db.scalars(
            select(Event.ical_uid)
            .join(Event.event_occurrences)
            .where(
                Event.calendar_source_id == source.id,
                EventOccurrence.start_datetime > datetime.now(timezone.utc),
            )
        )
    )
    left = coming & {entry.uid for entry in feed.entries} | feed.unreadable & coming
    return 2 * len(left) < len(coming)


def save(db: Session, source: CalendarSource, feed: Feed) -> None:
    """Make the events of a linked calendar equal to what it has now."""
    left_out = feed.too_old | feed.unreadable
    sync(
        db,
        None,
        [
            Listing(
                {
                    **entry.fields,
                    "org_id": source.org_id,
                    "category_id": source.category_id,
                    "calendar_source_id": source.id,
                    "ical_uid": entry.uid,
                    "source_url": source.url,
                    "topics": ["Free Food"]
                    if has_free_food(entry.fields["title"], entry.fields["description"])
                    else [],
                    "semester": infer_semester_from_datetime(
                        entry.fields["start_datetime"]
                    ),
                },
                entry.repeats,
                entry.is_canceled,
                entry.canceled,
            )
            for entry in feed.entries
        ],
        Event.calendar_source_id == source.id,
        # Some programs give an event another UID when it changes.
        (
            lambda event: event.ical_uid,
            lambda event: (event.title, event.start_datetime),
        ),
        whole=True,
        # It is theirs, so they can empty it.
        most_gone=math.inf,
        # The page of a course only has the hours of this semester. Those before stay in the weeks that they were in.
        unsure=lambda row: (
            row.ical_uid in left_out
            or term_of(row.ical_uid) is not None
            and _is_over_by_now(row)
        ),
        # Another reading of the same page can leave them out.
        quiet=lambda row: term_of(row.ical_uid) is not None,
    )
