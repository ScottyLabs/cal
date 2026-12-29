"""What people wrote about a group or an event, as the website shows it."""

import re

_MEETING = "|".join(
    (
        r"zoom\.us|meet\.google|teams\.microsoft|teams\.live|webex\.com",
        r"passcode|password|join zoom meeting|meeting (?:id|link):",
        # The number to dial, and the code to type after it.
        r"one tap mobile|find your local number|\bdial\b.*\d{3}|\d,,+\d",
    )
)
_MEETING_OR_ADDRESS = rf"{_MEETING}|\S+@\S+\.\w+"
# Some was pasted with a break after every 80 or so characters.
_WRAPPED = re.compile(r"(?<=[^\n]{55}[^\s.!?:;])\n(?=[a-z])")


# "CANCELED: Game Night", "[Cancelled] Game Night" or "Game Night (canceled)", and not "Canceled Plans Night".
_CALLED_OFF = re.compile(
    r"^\W*cancell?ed\s*([:!\])*|\u2013\u2014-]|$)|[(\[*-]\s*cancell?ed\W*$",
    re.IGNORECASE,
)


def is_called_off(title: str) -> bool:
    """What people write into the title when their calendar has no other way to say it."""
    return bool(_CALLED_OFF.search(title))


def fix_encoding(text: str) -> str:
    """TartanConnect stores some text as UTF-8 read as Windows-1252."""
    try:
        return text.encode("cp1252").decode()
    except UnicodeError:
        return text


def clean(text: str, *, with_addresses: bool = True) -> str | None:
    """Its paragraphs, without the sentences that have the link or the password of an online meeting."""
    private = _MEETING if with_addresses else _MEETING_OR_ADDRESS
    # Some write it as for a chat, and some calendars have it as HTML.
    text = re.sub(r"\*\*|^#+ ", "", text, flags=re.MULTILINE)
    text = re.sub(r"<br\s*/?>|</p>", "\n", text, flags=re.IGNORECASE)
    aside = re.compile(rf"\s*\([^()]*(?:{private})[^()]*\)", re.IGNORECASE)
    lines = []
    for line in fix_encoding(text.replace("\xa0", " ")).split("\n"):
        sentences = re.split(r"(?<=[.!?])\s+", aside.sub("", line.strip()))
        lines.append(
            " ".join(s for s in sentences if not re.search(private, s, re.IGNORECASE))
        )
    text = _WRAPPED.sub(" ", "\n".join(" ".join(line.split()) for line in lines))
    return re.sub(r"\n{3,}", "\n\n", text).strip() or None


_MEETING_LINK = re.compile(
    r"https?://[\w.-]*\b(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com)/[^\s<>\"']+",
    re.IGNORECASE,
)
# What is left of a place without its link.
_ONLY_ONLINE = re.compile(
    r"\W*((online|virtual|via|on|zoom|google|microsoft|meet|teams|webex|meeting|link|url|join)\b\W*)*",
    re.IGNORECASE,
)


def meeting_link(*texts: str) -> str | None:
    """The first link to an online meeting in them."""
    found = (_MEETING_LINK.search(text) for text in texts)
    return next((link[0] for link in found if link), None)


def without_meeting(place: str) -> str:
    """A place without the link or the password of an online meeting: "Online", or the room that it is in too."""
    if not re.search(_MEETING, place, re.IGNORECASE):
        return place
    parts = re.split(r"[\n,;|]|\s/\s|\s-\s|\bor\b", _MEETING_LINK.sub("", place))
    rooms = [
        part.strip()
        for part in parts
        if not _ONLY_ONLINE.fullmatch(part) and not re.search(_MEETING, part, re.I)
    ]
    return ", ".join(rooms) or "Online"


_FOOD = r"(?:food|snacks|breakfast|lunch|dinner|pizza|donuts|bagels|cookies|coffee|boba|refreshments|ice cream)"
_FREE_FOOD = re.compile(
    rf"(?<![-\w])(?<!no )free {_FOOD}\b|\b{_FOOD} (?:will be|is|are) (?:provided|served|free)\b",
    re.IGNORECASE,
)


def has_free_food(*texts: str | None) -> bool:
    """Only when they say so in these words. No other kind of event can be told from words so surely."""
    return any(_FREE_FOOD.search(text) for text in texts if text)


_COURSE = re.compile(r"\b(\d\d)-?(\d{3})\b")


def course_in(title: str) -> str | None:
    """The course that an event is for: "15-122" of "15122 study group". With several, it is for the first, so that nobody is on the page of every course."""
    found = _COURSE.search(title)
    return found and "-".join(found.groups())
