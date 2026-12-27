"""What every route needs from a request."""

import time
from contextlib import contextmanager
from datetime import date
from functools import wraps

from flask import Response, abort, g, jsonify, request
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge
from werkzeug.routing import IntegerConverter

from app.env import detect_env
from app.models.picture import MOST_PIXELS, jpeg_size
from app.utils.auth import me
from app.utils.date import parse_day

# The largest number that a column can have.
BIGGEST = 2**63 - 1


class Number(IntegerConverter):
    """An <int:...> in an address."""

    def to_python(self, value: str) -> int:
        number = super().to_python(value)
        if number > BIGGEST:
            abort(400, "The number in the address is too large")
        return number


def check_address() -> None:
    """The database refuses text with a zero byte."""
    if any("\0" in text for text in (request.path, *request.args.values())):
        abort(400, "The address has a character that cannot be there")


def _can_be_saved(data) -> bool:
    left = [data]
    while left:
        value = left.pop()
        if isinstance(value, dict):
            left += value.values()
        elif isinstance(value, list):
            left += value
        elif isinstance(value, str) and "\0" in value:
            return False
        elif isinstance(value, int) and abs(value) > BIGGEST:
            return False
    return True


def body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, "Body must be a JSON object")
    if not _can_be_saved(data):
        abort(400, "A number is too large, or a text has a zero byte")
    return data


def short_list(data: dict, name: str, of: type, longest: int) -> list:
    """The list with this name in a body."""
    items = data.get(name)
    if not isinstance(items, list) or not all(isinstance(item, of) for item in items):
        abort(400, f"{name} must be a list")
    if len(items) > longest:
        abort(400, f"{name} can have at most {longest} entries")
    return items


def day_arg(name: str) -> date | None:
    """The date in the address, like ?day=2027-01-31."""
    text = request.args.get(name)
    day = parse_day(text)
    if text and not day:
        abort(400, f"{name} must be a date")
    return day


MAX_MESSAGE = 500


def message_of(data: dict, longest: int = MAX_MESSAGE) -> str | None:
    """What the host tells the people who go."""
    message = data.get("message")
    if message is None:
        return None
    if not isinstance(message, str) or len(message) > longest:
        abort(400, f"message must be text of at most {longest} characters")
    return message.strip() or None


def small_body(largest: int) -> bytes:
    """The file that is the body, of at most this many bytes."""
    request.max_content_length = largest
    try:
        return request.get_data(cache=False)
    except RequestEntityTooLarge:
        abort(413, "The file is too large")


# The web app makes pictures smaller before it sends them.
MAX_PICTURE = 700_000


def jpeg_body(largest: int = MAX_PICTURE) -> bytes:
    jpeg = small_body(largest)
    size = jpeg_size(jpeg)
    if not size or min(size) == 0:
        abort(400, "Body must be a JPEG")
    if max(size) > MOST_PIXELS:
        abort(400, f"The picture can have at most {MOST_PIXELS} pixels on a side")
    return jpeg


# A worker has 4 threads, and the other one keeps answering.
MOST_AT_ONCE = 3
_busy: set[tuple[str, int]] = set()


@contextmanager
def one_at_a_time(what: str):
    """For what waits long for another site, `what` for short. Neither one person nor a few can keep every thread of the server waiting, and no transaction stays open meanwhile."""
    mine = what, me().id
    if mine in _busy:
        abort(429, "We're still working on your last request. Try again in a minute.")
    if len(_busy) >= MOST_AT_ONCE:
        abort(503, "CMU Cal is busy. Try again in a minute.")
    _busy.add(mine)
    g.db.commit()
    try:
        yield
    finally:
        _busy.discard(mine)


def for_a_while(response, seconds: int):
    """The same for everyone, so it can be kept."""
    response.headers["Cache-Control"] = f"public, max-age={seconds}"
    return response


# In the environment of a request of services/warming.py, which makes an answer again before it is too old, so that no visitor waits for it.
RENEWS = "cal.renews"
RENEWED_EVERY = 45

# {name of a view: (until when, its answer)}
_kept: dict[str, tuple[float, bytes]] = {}


def the_same_for_all(seconds: int):
    """For a view without parameters that never looks at who asks. Browsers keep its answer, and so does the server for whoever comes next, both until it is this old. The server does so in production only, so that a developer sees every change at once."""

    def decorate(view):
        @wraps(view)
        def answer():
            now = time.monotonic()
            until, data = _kept.get(view.__name__, (now, b""))
            early = RENEWED_EVERY if RENEWS in request.environ else 0
            if until <= now + early:
                until, data = now + seconds, view().get_data()
                if detect_env() == "production":
                    _kept[view.__name__] = until, data
            response = Response(data, mimetype="application/json")
            return for_a_while(response, round(until - now))

        return answer

    return decorate


def say_why(error: HTTPException):
    """Every refusal and failure as {"error": "..."}. Flask logs the reason of a failure, and the answer never has it."""
    message = "Internal server error" if error.code == 500 else error.description
    response = jsonify({"error": message})
    response.status_code = error.code or 500
    return response
