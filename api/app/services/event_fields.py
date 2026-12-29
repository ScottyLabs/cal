"""What someone writes about an event: whether it can be, and as the database has it."""

import re
from datetime import date, datetime, timedelta, timezone
from typing import Any
from unicodedata import category
from zoneinfo import ZoneInfo

from flask import abort

from app.api.request import short_list
from app.models.enums import FrequencyType
from app.models.event_dates import OF_ONE_DATE
from app.models.goes_on import ONLY_HERE
from app.models.models import Event
from app.models.picture import POSTERS
from app.models.questions import checked_questions
from app.utils.date import TIMEZONES, parse_time

# What a person writes. The form sends others back unchanged, and those are skipped.
FIELDS = ONLY_HERE - {"signup_minutes"} | {
    "signup_closes",
    "title",
    "description",
    "start_datetime",
    "end_datetime",
    "is_all_day",
    "event_timezone",
    "location",
    "category_id",
    "topics",
}
# A change to these can be for some dates. The others say who can come to all of them, and what the poster is.
OF_DATES = OF_ONE_DATE | {"is_all_day", "event_timezone"}
REQUIRED = ("title", "start_datetime", "end_datetime", "event_timezone", "location")
MAX_LENGTHS = {"title": 200, "location": 200, "description": 5000, "signup_url": 500}
PATTERN = ("count", "until", "by_day", "by_month_day", "by_month")
MAX_TIMES = 200
MAX_SPOTS = 2000
MAX_TOPICS = 40
MAX_AGE = timedelta(days=5 * 365)


def checked(data: dict, before: dict | None = None) -> dict[str, Any]:
    """The FIELDS in it, ready for the database. `before`: those of the event that they change."""
    fields = {key: value for key, value in data.items() if key in FIELDS}
    for name, value in fields.items():
        if value is None:
            # The deadline is stored as signup_minutes.
            column = Event.__table__.columns.get(name)
            if column is not None and not column.nullable:
                abort(400, f"{name} cannot be null")
        elif name in MAX_LENGTHS:
            if not isinstance(value, str):
                abort(400, f"{name} must be text")
            value = fields[name] = value.strip()
            if len(value) > MAX_LENGTHS[name]:
                abort(400, f"{name} can have at most {MAX_LENGTHS[name]} characters")
            if name == "signup_url" and not re.fullmatch(r"https?://[^\s<>\"]+", value):
                abort(400, "signup_url must be a link")
        elif name in ("is_all_day", "guest_list", "is_listed"):
            if not isinstance(value, bool):
                abort(400, f"{name} must be true or false")
        elif name == "poster":
            if type(value) is not int or not 0 <= value < POSTERS:
                abort(400, f"poster must be a number below {POSTERS}")
        elif name == "spots":
            if type(value) is not int or not 1 <= value <= MAX_SPOTS:
                abort(400, f"spots must be a number from 1 to {MAX_SPOTS}")
        elif name == "topics":
            fields[name] = short_list(data, name, str, MAX_TOPICS)
            if any(len(topic) > 60 for topic in value):
                abort(400, "A topic can have at most 60 characters")
        elif name == "questions":
            fields[name] = checked_questions(value)
        else:
            try:
                if name in ("start_datetime", "end_datetime", "signup_closes"):
                    fields[name] = parse_time(value)
                elif name == "event_timezone":
                    if value not in TIMEZONES:
                        raise ValueError
                else:
                    fields[name] = int(value)
            except (AttributeError, KeyError, TypeError, ValueError):
                abort(400, f"Invalid {name}")
    # Also not one of only spaces or letters that nobody can see.
    if "title" in fields and all(
        category(letter)[0] in "CZ" for letter in fields["title"]
    ):
        abort(400, "An event needs a title")
    if "signup_closes" in fields:
        closes = fields.pop("signup_closes")
        fields["signup_minutes"] = closes and _minutes_before(
            closes, {**(before or {}), **fields}
        )
    return fields


def _minutes_before(closes: datetime, fields: dict[str, Any]) -> int:
    zone = ZoneInfo(fields["event_timezone"])
    before = fields["start_datetime"].astimezone(zone) - closes.astimezone(zone)
    if abs(before) > timedelta(days=366):
        abort(400, "signup_closes must be within a year of the event")
    return before // timedelta(minutes=1)


def check_event(event: Event) -> None:
    if event.end_datetime < event.start_datetime:
        abort(400, "end_datetime is before start_datetime")
    if not event.guest_list and (
        event.spots or event.signup_minutes is not None or event.questions
    ):
        abort(400, "spots, signup_closes and questions need a guest_list")
    if event.guest_list and event.signup_url:
        abort(400, "People sign up here or at signup_url, not both")


def _is_pattern(repeats: dict) -> bool:
    """Whether it has days that exist. The search for a February 30 only ends in the year 9999."""
    frequency, by_day = repeats["frequency"], repeats.get("by_day")
    month: Any = repeats.get("by_month")
    day: Any = repeats.get("by_month_day")
    if by_day is not None:
        if day or month or not isinstance(by_day, list) or not by_day:
            return False
        days = {"WEEKLY": r"%s", "MONTHLY": r"(-1|[1-4])%s"}.get(frequency)
        return days is not None and all(
            re.fullmatch(days % "(MO|TU|WE|TH|FR|SA|SU)", str(code)) for code in by_day
        )
    if month is None and day is None:
        return True
    if frequency == "MONTHLY":
        return month is None and type(day) is int and 1 <= day <= 31
    if frequency != "YEARLY":
        return False
    try:
        # A leap year, for February 29.
        date(2024, month, day)
    except (TypeError, ValueError):
        return False
    return True


def check_repeats(repeats, start: datetime) -> None:
    if not isinstance(repeats, dict) or (
        repeats.get("frequency") not in FrequencyType.__members__
    ):
        abort(400, "Invalid recurrence frequency")
    interval, until = repeats.get("interval"), repeats.get("until")
    if not (interval is None or type(interval) is int and 1 <= interval <= 366):
        abort(400, "interval must be a number from 1 to 366")
    if not _is_pattern(repeats):
        abort(400, "An event cannot repeat in that way")
    try:
        parse_time(until or "2000-01-01")
    except (AttributeError, TypeError, ValueError):
        abort(400, "Invalid until")
    if not isinstance(repeats.get("skips_days_off", False), bool):
        abort(400, "skips_days_off must be true or false")
    count = repeats.get("count")
    if count is not None and not (type(count) is int and 1 <= count <= MAX_TIMES):
        abort(400, f"An event can repeat 1 to {MAX_TIMES} times")
    check_first_date(start)


def check_first_date(start: datetime) -> None:
    # Each date of an event that repeats is stored.
    if start < datetime.now(timezone.utc) - MAX_AGE:
        abort(400, "An event that repeats cannot start more than 5 years ago")


def changed_fields(data: dict, before: dict) -> dict[str, Any]:
    """Those that are not as `before`."""
    # An empty description is the same as none.
    before = {**before, "description": before["description"] or ""}
    changed = {
        name: value
        for name, value in checked(data, before).items()
        if (value or "" if name == "description" else value) != before[name]
    }
    # None would be what its source says again.
    if changed.get("signup_url", "") is None:
        changed["signup_url"] = ""
    return changed
