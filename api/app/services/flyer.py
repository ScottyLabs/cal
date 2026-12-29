"""What the flyer of an event says, to fill in the form of a new event. The picture is not kept."""

import re
from datetime import datetime
from zoneinfo import ZoneInfo

from app.services import ai
from app.utils.date import parse_day

TASK = """You read the flyer of an event at Carnegie Mellon University for the form of a campus calendar.
Today is {today}. A date without a year is the next one with that day. "Every Wednesday" without a date starts on the next Wednesday.
Use the words of the flyer. Leave what it does not say as an empty string, and never guess.
If the picture does not announce an event, leave everything empty."""

# As the web app has them, in utils/kinds.ts.
KINDS = ["food", "career", "arts", "sports"]
CLOCK = re.compile(r"([01]\d|2[0-3]):[0-5]\d")


def _text(description: str) -> dict:
    return {"type": "string", "description": description}


FIELDS = {
    "title": _text("The name of the event, without its date and place"),
    "date": _text("The first date, YYYY-MM-DD"),
    "start_time": _text("HH:MM on a 24-hour clock"),
    "end_time": _text("HH:MM on a 24-hour clock"),
    "weekly": {"type": "boolean", "description": "It says that it is every week"},
    "location": _text("The building and room, or another place"),
    "kinds": {
        "type": "array",
        "items": {"type": "string", "enum": KINDS},
        "description": "Which of these it clearly is: free food or drinks for who comes, a career or recruiting event, a performance, concert, film or exhibition, a game, practice or workout. Mostly none",
    },
    "description": _text("What else someone who may come wants to know, with any link"),
}
SCHEMA = {
    "type": "object",
    "properties": FIELDS,
    "required": list(FIELDS),
    "additionalProperties": False,
}
MAX_LENGTHS = {"title": 200, "location": 200, "description": 5000}


def read_flyer(jpeg: bytes) -> dict | None:
    """The FIELDS, each empty when the flyer does not say it. None when it is not the flyer of an event."""
    today = f"{datetime.now(ZoneInfo('America/New_York')):%A, %Y-%m-%d}"
    answer = ai.ask(TASK.format(today=today), [ai.picture(jpeg)], SCHEMA)
    read: dict[str, str | list[str]] = {
        name: str(answer.get(name) or "").strip()[:longest]
        for name, longest in MAX_LENGTHS.items()
    }
    day = parse_day(answer.get("date"))
    read["date"] = day.isoformat() if day else ""
    for name in ("start_time", "end_time"):
        time = str(answer.get(name) or "")
        read[name] = time if CLOCK.fullmatch(time) else ""
    if not read["title"]:
        return None
    kinds = answer.get("kinds")
    read["kinds"] = [
        kind for kind in KINDS if isinstance(kinds, list) and kind in kinds
    ]
    return {**read, "weekly": answer.get("weekly") is True}
