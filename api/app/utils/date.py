from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo, available_timezones

from dateutil.parser import isoparse

DEFAULT_TZ = ZoneInfo("America/New_York")  # pick what's right for your feed


# Those that browsers know too. Python also takes the names of some files that are no timezones.
TIMEZONES = {
    name
    for name in available_timezones()
    if name not in ("Factory", "localtime", "posixrules")
    and not name.startswith("SystemV/")
}


def today() -> date:
    """In Pittsburgh. The server is on UTC."""
    return datetime.now(DEFAULT_TZ).date()


def parse_day(value) -> date | None:
    """The date in "2027-01-31", or None for anything else."""
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


# Beyond these, some timezones have no date for it.
YEARS = range(2000, 2100)


def parse_time(value: str) -> datetime:
    """The time that someone sent. An AttributeError, TypeError or ValueError for anything else."""
    time = ensure_aware_datetime(value)
    if time.year not in YEARS:
        raise ValueError(f"The year {time.year}")
    return time


def _ensure_aware(dt):
    if dt is None:
        return None
    if isinstance(dt, date) and not isinstance(dt, datetime):
        dt = datetime(dt.year, dt.month, dt.day)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def ensure_aware_datetime(dt):
    if isinstance(dt, str):
        dt = isoparse(dt)

    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)

    return dt


def infer_semester_from_datetime(dt: datetime | str) -> str:
    if isinstance(dt, str):
        # Handles "2026-01-05T05:00:00.000Z"
        dt = datetime.fromisoformat(dt.replace("Z", "+00:00"))
    # Ensure timezone-aware UTC
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)

    year = dt.year
    month = dt.month

    if month <= 5:
        return f"Spring_{str(year)[-2:]}"
    elif month <= 8:
        return f"Summer_{str(year)[-2:]}"
    else:
        return f"Fall_{str(year)[-2:]}"
