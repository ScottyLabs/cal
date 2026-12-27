"""What every route needs from a request."""

import time
from contextlib import contextmanager
from datetime import date
from functools import wraps

from flask import Response, abort, jsonify, request
from werkzeug.exceptions import HTTPException

from app.env import detect_env
from app.utils.auth import me
from app.utils.date import parse_day


def body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, "Body must be a JSON object")
    return data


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
    if (request.content_length or 0) > largest:
        abort(413, "The file is too large")
    return request.get_data(cache=False)


# The web app makes pictures smaller before it sends them.
MAX_PICTURE = 700_000


def jpeg_body(largest: int = MAX_PICTURE) -> bytes:
    jpeg = small_body(largest)
    if not jpeg.startswith(b"\xff\xd8\xff"):
        abort(400, "Body must be a JPEG")
    return jpeg


_busy: set[int] = set()


@contextmanager
def one_at_a_time():
    """For what waits long for another site. One person cannot keep every thread of the server waiting."""
    user_id = me().id
    if user_id in _busy:
        abort(429, "We're still reading your last one. Try again in a minute.")
    _busy.add(user_id)
    try:
        yield
    finally:
        _busy.discard(user_id)


def for_a_while(response, seconds: int):
    """The same for everyone, so it can be kept."""
    response.headers["Cache-Control"] = f"public, max-age={seconds}"
    return response


# {name of a view: (until when, its answer)}
_kept: dict[str, tuple[float, bytes]] = {}


def the_same_for_all(seconds: int):
    """For a view without parameters that never looks at who asks. Browsers keep its answer, and so does the server for whoever comes next, both until it is this old. The server does so in production only, so that a developer sees every change at once."""

    def decorate(view):
        @wraps(view)
        def answer():
            now = time.monotonic()
            until, data = _kept.get(view.__name__, (now, b""))
            if until <= now:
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
