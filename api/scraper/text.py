"""What people wrote about a group or an event, as the website shows it."""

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
_MEETING = r"zoom\.us|meet\.google|teams\.microsoft|webex\.com|passcode|password|join zoom meeting|meeting (?:id|link):"
_MEETING_OR_ADDRESS = rf"{_MEETING}|\S+@\S+\.\w+"
# Some was pasted with a break after every 80 or so characters.
_WRAPPED = re.compile(r"(?<=[^\n]{55}[^\s.!?:;])\n(?=[a-z])")


def fix_encoding(text: str) -> str:
    """TartanConnect stores some text as UTF-8 read as Windows-1252."""
    try:
        return text.encode("cp1252").decode()
    except UnicodeError:
        return text


def clean(text: str, *, with_addresses: bool = True) -> str | None:
    """Its paragraphs, without the sentences that have the link or the password of an online meeting."""
    private = _MEETING if with_addresses else _MEETING_OR_ADDRESS
    # Some write it as for a chat.
    text = re.sub(r"\*\*|^#+ ", "", text, flags=re.MULTILINE)
    aside = re.compile(rf"\s*\([^()]*(?:{private})[^()]*\)", re.IGNORECASE)
    lines = []
    for line in fix_encoding(text.replace("\xa0", " ")).split("\n"):
        sentences = re.split(r"(?<=[.!?])\s+", aside.sub("", line.strip()))
        lines.append(
            " ".join(s for s in sentences if not re.search(private, s, re.IGNORECASE))
        )
    text = _WRAPPED.sub(" ", "\n".join(" ".join(line.split()) for line in lines))
    return re.sub(r"\n{3,}", "\n\n", text).strip() or None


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
