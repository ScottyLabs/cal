"""What some list as an event, and where."""

import logging
import re
from collections.abc import Callable, Sequence
from datetime import datetime, timedelta
from typing import TypeVar

log = logging.getLogger(__name__)
Row = TypeVar("Row")
Read = TypeVar("Read")

# Of the rows of a list. When more cannot be read, the site has changed.
MOST_ODD = 0.02

# What some post as an event: payments, placeholders, sales and deadlines.
_NO_EVENT = re.compile(
    r"^HOLD\b|\b(roster|fees?|dues|payments?|team registration|deadline|merch|template)\b",
    re.IGNORECASE,
)
_NOTED = re.compile(r"^CONFIRMED\b[\s:-]*(?=\w)", re.IGNORECASE)
# These can also be the name of an evening, but not when they go on for days.
_NO_EVENT_FOR_DAYS = re.compile(
    r"\b(registration|sale|(pre-?)?orders?|t-?shirts?)\b", re.IGNORECASE
)


def read_each(
    rows: Sequence[Row], read: Callable[[Row], Read], what: str
) -> tuple[list[Read], list[Row]]:
    """What `read` makes of each row, and the few that it could not read, so that one of them does not keep all others from being read. `what`: their name in the log."""
    found, odd = [], []
    for row in rows:
        try:
            found.append(read(row))
        except (ArithmeticError, AttributeError, LookupError, TypeError, ValueError):
            log.exception("Could not read one of the %s", what)
            odd.append(row)
    refuse_many(len(odd), len(rows), what)
    return found, odd


def refuse_many(odd: int, of: int, what: str) -> None:
    if odd > max(1, of * MOST_ODD) or odd and odd == of:
        raise RuntimeError(f"Could not read {odd} of {of} {what}")


def is_event(title: str, start: datetime, end: datetime) -> bool:
    return not _NO_EVENT.search(title) and not (
        end - start >= timedelta(days=1) and _NO_EVENT_FOR_DAYS.search(title)
    )


def tidy_title(title: str) -> str:
    """Without what some offices note for themselves: "CONFIRMED MCC Workshop"."""
    return _NOTED.sub("", title.strip())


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
