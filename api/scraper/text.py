"""What some list as an event, and where."""

import re
from datetime import datetime, timedelta

# What some post as an event: payments, placeholders, sales and deadlines.
_NO_EVENT = re.compile(
    r"^HOLD\b|\b(roster|fees?|dues|payments?|team registration|deadline|merch|template)\b",
    re.IGNORECASE,
)
# These can also be the name of an evening, but not when they go on for days.
_NO_EVENT_FOR_DAYS = re.compile(
    r"\b(registration|sale|(pre-?)?orders?|t-?shirts?)\b", re.IGNORECASE
)


def is_event(title: str, start: datetime, end: datetime) -> bool:
    return not _NO_EVENT.search(title) and not (
        end - start >= timedelta(days=1) and _NO_EVENT_FOR_DAYS.search(title)
    )


def tidy_place(place: str) -> str:
    """ "Hunt Library, , Hunt Library" is "Hunt Library", and "Details soon!" is no place."""
    if re.search(
        r"\bto be (determined|announced)\b|\bdetails soon\b", place, re.IGNORECASE
    ):
        return "TBD"
    parts = {part.strip().casefold(): part.strip() for part in place.split(",")}
    parts.pop("", None)
    parts.pop("united states", None)
    return ", ".join(parts.values())
