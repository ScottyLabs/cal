"""The place that the public text of an event names, for an event whose source does not say where it is.

It is a reading and not a fact: the website shows it as "From the description". When the text names several places, or none for certain, there is none.
"""

import re
from collections.abc import Iterator
from typing import NamedTuple

# What sources write for a place that they do not say.
UNKNOWN = re.compile(
    r"\s*(tb[ad]|n/a|see tartanconnect|see event page)?\s*", re.IGNORECASE
)

# {code: its full name, and what people say before the number of a room}
BUILDINGS = {
    "AH": ("Alumni House", ""),
    "AN": ("Ansys Hall", "Ansys"),
    "BH": ("Baker Hall", "Baker"),
    "CFA": ("College of Fine Arts", ""),
    "CUC": ("(?:Jared L\\. )?Cohon (?:University )?Center", "Cohon|UC"),
    "CYH": ("Cyert Hall", "Cyert"),
    "DH": ("Doherty Hall", "Doherty"),
    "GHC": (
        "Gates(?: ?&| and|-)? ?Hillman(?: Cent(?:er|re)s?| Complex)?|Gates Center",
        "Gates|Hillman",
    ),
    "HBH": ("Hamburg Hall", "Hamburg"),
    "HH": ("Hamerschlag Hall", "Hamerschlag"),
    "HL": ("Hunt Library", "Hunt"),
    "HOA": ("Hall of the Arts", ""),
    "MI": ("Mellon Institute", ""),
    "MM": ("Margaret Morrison(?: Carnegie)? Hall", "MMCH|Margaret Morrison"),
    "NSH": ("Newell[- ]Simon Hall", "Newell[- ]Simon"),
    "PC": ("Posner Center", ""),
    "PCA": ("Purnell Center", "Purnell"),
    "PH": ("Porter Hall", "Porter"),
    "POS": ("Posner Hall", "Posner"),
    "SC": ("Scott Hall", "Scott"),
    "SH": ("Scaife Hall", "Scaife"),
    "TCS": ("TCS Hall", ""),
    "TEP": ("Tepper (?:Building|Quad)", "Tepper"),
    "WEH": ("Wean Hall", "Wean"),
    "WH": ("Warner Hall", "Warner"),
    "WWG": ("West Wing", ""),
    # CMU Maps has no code for these.
    "Highmark Center": (
        "Highmark Center(?: for Health, Wellness,? (?:and|&) Athletics)?",
        "Highmark",
    ),
    "Merson Courtyard": ("Merson Courtyard", ""),
}
# Rooms with a name instead of a number, by building.
NAMED = {
    "CUC": "Rangos(?: [123]| Ballroom| Hall)?|McConomy(?: Auditorium)?|Connan(?: Room)?|Wiegand Gym(?:nasium)?|Dowd Room|Danforth (?:Conference Room|Lounge)|Kirr Commons|McKenna Room|Peter Room|Wright Room|Pake Room|Schatz(?: Dining Room)?|Class of '?(?:87|89)(?: Room)?|Studio Theater|Nexus(?: of Community Engagement)?|Wean Commons",
    "GHC": "Rashid Auditorium",
    "TEP": "Simmons (?:[AB] )?Auditorium",
}
_NUMBER = r"(?:(?:LL|[A-FM])\d{2,4}|\d{3,4})[A-Z]{0,2}\b"
_ROOM = rf"(?:[\s,:-]+(?:(?:Class)?room\s+|Rm\.?\s+)?(?P<number>{_NUMBER}))"


# Codes only in capitals: "an 1800" is not Ansys Hall.
_PLACES = {
    code: re.compile(
        rf"\b(?:(?P<named>{NAMED.get(code, '(?!)')})|(?P<full>{full})|(?P<short>(?-i:{code})|{short or '(?!)'})){_ROOM}?(?!\w)",
        re.IGNORECASE,
    )
    for code, (full, short) in BUILDINGS.items()
}
_ROOM_BEFORE = re.compile(
    rf"\b(?:(?:Class)?room|Rm\.?)\s+({_NUMBER})[\s,(]", re.IGNORECASE
)
_ADDRESS = re.compile(
    r"\b\d+ (?:[A-Z][\w.'-]* ){1,4}(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Ln|Lane|Way|Pl|Place)\b\.?(?:,? Pittsburgh)?(?:,? PA)?(?: \d{5})?"
)
# Pitt has buildings with the same names.
_ELSEWHERE = re.compile(r"\bPitt\b|\bUniversity of\b")

# "Where: DH 2210"
_LABEL = re.compile(
    r"(?:(?:^|[\n|\u2022\u00b7*])[\s\U0001f4cd]*(?:where|location|venue|place|room)\s*(?::|\s[-\u2013\u2014]\s)|\U0001f4cd)\s*([^\n|]{2,120})",
    re.IGNORECASE,
)
# "in the", "@ ", "visiting the", before a name
_BEFORE = re.compile(
    r"(?:\b(?:[Ii]n|[Aa]t|[Ii]nside|[Oo]utside|[Vv]isiting)\s+|@\s*)(?:the\s+|our\s+|CMU's\s+)?(?=[A-Z0-9\"'])"
)
# What comes after the place in a sentence.
_AFTER = re.compile(
    r"[.!?;](?=\s|$)|\n|\s[-\u2013\u2014|]\s|\s(?:from|for|on|with|where|to|as|who|every|this|starting|beginning|before|after|between|when|during|while|if|so|is|are|will|and (?:we|you|our|will|then|join|enjoy))\s|,\s+(?:and|where|we|you|from|on|just|or)\s|\s(?:at|@)\s*\d|\s(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?\b|\s\(?\d{1,2}(?::\d\d)?\s*[ap]\.?m\b",
    re.IGNORECASE,
)
# Words that make it the place of something else.
_OTHER = re.compile(
    r"\b(?:pick(?:ed)?[- ]?up|drop(?:ped)?[- ]?off?|office|shuttles?|bus(?:es)?|after[- ]?party|parking|registered|based|headquarter\w*|work(?:s|ed)?|professor|director|student at|studied|located|internships?|companies|then|afterwards|return\w*|sign up|questions|apply)\b[^.!?\n]*$",
    re.IGNORECASE,
)
# A home is not for a public calendar, also when the text is public.
_HOME = re.compile(
    r"\b(?:\w+'s?|my|our|her|his|their)\s+(?:house|home|apartment|place)\b|\b(?:apt|unit|buzz|rooftop)\b",
    re.IGNORECASE,
)

_ONLINE = re.compile(
    r"\b(?:via|on|over|through) (?:zoom|google meet|(?:microsoft )?teams)\b|\b(?:held|meet|join us) (?:virtually|online)\b|\ban? (?:optional )?virtual (?:\w+ )?(?:event|panel|session|talk|workshop)\b",
    re.IGNORECASE,
)
_ONLINE_TITLE = re.compile(r"\b(?:virtual|online|webinar)\b", re.IGNORECASE)
_ALSO_IN_PERSON = re.compile(
    r"\bhybrid\b|\bin[- ]person\b|\bon[- ]campus\b|\bfor (?:virtual|online|remote) (?:guests|attendees|participants)\b|\bzoom option\b|\balso\b[^.\n]{0,30}\b(?:zoom|online|virtually)\b",
    re.IGNORECASE,
)


class _Place(NamedTuple):
    text: str
    # A code of BUILDINGS, or an address.
    building: str
    is_room: bool


def _read(words: str) -> list[_Place]:
    if _ELSEWHERE.search(words):
        return []
    found = []
    for code, pattern in _PLACES.items():
        for match in pattern.finditer(words):
            if match["named"]:
                found.append(_Place(f"{match['named']}, {code}", code, True))
                continue
            before = _ROOM_BEFORE.search(words[: match.start()])
            number = match["number"] or (before and before[1])
            # "Tepper" alone is the school, and "SC" can be anything.
            if match["full"] or number:
                name = match["full"] or match["short"]
                text = f"{name} {number}" if number else name
                found.append(_Place(text, code, bool(number)))
    if not found and (match := _ADDRESS.search(words)):
        # "Alumni House (5017 Forbes Ave.)", "Address: 225 Penn Avenue"
        name = words[: match.start()].rpartition(":")[2].strip(" ,(")
        text = ", ".join(filter(None, (name, match[0].rstrip("."))))
        found.append(_Place(text, match[0], False))
    return found


def _named(text: str) -> Iterator[str]:
    """What follows "in" or "at", up to the end of what can be a place."""
    for match in _BEFORE.finditer(text):
        start = match.end()
        if _OTHER.search(text[max(0, match.start() - 90) : match.start()]):
            continue
        words = text[start : start + 110]
        # A place has at least three letters: "St. " and "A. " do not end it.
        end = _AFTER.search(words, 3)
        yield words[: end.start()] if end else words


def place_in_text(title: str, description: str | None) -> str | None:
    """ "Highmark Center 104", "Class of '89 Room, CUC", "4902 Forbes Ave" or "Online"."""
    title, text = (
        re.sub("[\u2018\u2019]", "'", part) for part in (title, description or "")
    )
    said = [
        re.split(r"\s(?:when|time|date)\s*:", w, flags=re.IGNORECASE)[0]
        for w in _LABEL.findall(text)
    ]
    last = re.findall(r"\s[-\u2013\u2014@|]\s([^-\u2013\u2014|]{3,60})$", title)
    for candidates in (said, [*_named(title), *_named(text)], last):
        found = [
            place
            for words in candidates
            if not _HOME.search(words)
            for place in _read(words)
        ]
        if not found:
            continue
        rooms = {place.text.casefold() for place in found if place.is_room}
        if len({place.building for place in found}) > 1 or len(rooms) > 1:
            return None
        return max(found, key=lambda place: place.is_room).text
    if _ALSO_IN_PERSON.search(f"{title}\n{text}"):
        return None
    return "Online" if _ONLINE_TITLE.search(title) or _ONLINE.search(text) else None
