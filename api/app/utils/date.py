from datetime import date, datetime, timezone
from typing import Optional
from zoneinfo import ZoneInfo

from dateutil.parser import isoparse

DEFAULT_TZ = ZoneInfo("America/New_York")  # pick what's right for your feed


def parse_day(value) -> date | None:
    """The date in "2027-01-31", or None for anything else."""
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def decoded_dt_with_tz(component, key: str, default_tz: ZoneInfo = DEFAULT_TZ):
    prop = component.get(key)
    if not prop:
        return None

    dt = component.decoded(key)  # may be date or datetime; may have tz

    # All-day DATE (no time)
    if isinstance(dt, date) and not isinstance(dt, datetime):
        # represent midnight in the default_tz; DB will store as UTC
        return datetime(dt.year, dt.month, dt.day, 0, 0, tzinfo=default_tz)

    # DATE-TIME
    if isinstance(dt, datetime):
        if dt.tzinfo is not None:
            return dt  # already aware (could be a VTIMEZONE tz)
        # Try TZID param on the property
        tzid = getattr(prop, "params", {}).get("TZID")
        tz = ZoneInfo(tzid) if tzid else default_tz
        return dt.replace(tzinfo=tz)

    return None


def normalize_occurrence(occ_start: datetime, event_tz):
    if occ_start.tzinfo is None:
        return occ_start.replace(tzinfo=event_tz)
    return occ_start.astimezone(event_tz)


def normalize_set_to_tz(dts, tz):
    out = set()
    for dt in dts:
        if dt.tzinfo is None:
            out.add(dt.replace(tzinfo=tz))
        else:
            out.add(dt.astimezone(tz))
    return out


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


def _parse_iso(iso_str: Optional[str]) -> Optional[datetime]:
    if not iso_str:
        return None
    # Python 3.11+: fromisoformat handles Z by replace
    if iso_str.endswith("Z"):
        iso_str = iso_str[:-1] + "+00:00"
    return datetime.fromisoformat(iso_str)


def _parse_iso_aware(s: str = None, timezone: ZoneInfo = None) -> Optional[datetime]:
    if not s:
        return None
    # Support trailing 'Z'
    if isinstance(s, str) and s.endswith("Z"):
        s = s[:-1] + "+00:00"
    dt = datetime.fromisoformat(s) if isinstance(s, str) else s
    # Ensure tz-aware
    if timezone:
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone)
        else:
            dt = dt.astimezone(timezone)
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
