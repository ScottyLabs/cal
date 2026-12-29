"""What every route needs from a request."""

import re
import time
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from datetime import time as clock
from functools import wraps
from typing import NamedTuple

from flask import Response, abort, g, jsonify, request
from sqlalchemy import ScalarSelect, column, func, select, table
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge
from werkzeug.routing import IntegerConverter

from app.models.picture import MOST_PIXELS, jpeg_size
from app.utils.auth import me
from app.utils.date import DEFAULT_TZ, parse_day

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
        # Half of an emoji is left when a text is cut in the middle of it.
        elif isinstance(value, str) and re.search(r"[\0\ud800-\udfff]", value):
            return False
        elif isinstance(value, int) and abs(value) > BIGGEST:
            return False
    return True


def body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, "Body must be a JSON object")
    if not _can_be_saved(data):
        abort(
            400, "A number is too large, or a text has a character that cannot be saved"
        )
    return data


def short_list(data: dict, name: str, of: type, longest: int) -> list:
    """The list with this name in a body."""
    items = data.get(name)
    if not isinstance(items, list) or not all(type(item) is of for item in items):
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


# Six weeks of a month, and a day on both sides for people in other timezones.
MAX_DAYS = 44


def weeks_arg() -> tuple[datetime, datetime]:
    """From the start of `start` up to the start of `end`, both YYYY-MM-DD in the address."""
    start, end = day_arg("start"), day_arg("end")
    if not start or not end or not 0 < (end - start).days <= MAX_DAYS:
        abort(400, f"start and end must be dates at most {MAX_DAYS} days apart")
    return (
        datetime.combine(start, clock(), DEFAULT_TZ),
        datetime.combine(end, clock(), DEFAULT_TZ),
    )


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


# In the environment of a request of services/warming.py, which looks whether an answer is still true, so that no visitor waits for another one.
RENEWS = "cal.renews"
RENEWED_EVERY = 45
# How long it takes at most until an answer has what was written: the database counts it within 10 seconds.
LATE = 60
# After so long without a look at it, whoever asks gets an answer of their own.
ALONE = 600


class Kept(NamedTuple):
    data: bytes
    state: tuple
    # In the time of the server: when it is over by itself, and when someone looked at it last.
    until: float
    seen: float


# By the name of the view.
_kept: dict[str, Kept] = {}


COUNTS = ("n_tup_ins", "n_tup_upd", "n_tup_del")


def written(*models) -> ScalarSelect:
    """A number that is another one after anything was written to their tables. The database counts that anyway, so nothing is read. When it loses count, everything counts as changed."""
    names = [model.__tablename__ for model in models]
    counts = table("pg_stat_user_tables", *map(column, ("relname", *COUNTS)))
    total = func.sum(sum(counts.c[name] for name in COUNTS))
    return select(total).where(counts.c.relname.in_(names)).scalar_subquery()


def the_same_for_all(seconds: int, *state: ScalarSelect):
    """For a view without parameters that never looks at who asks. The server keeps its answer for as long as the `state` in the database is the same, so that has to say it when anything in the answer changes. Without one it is only made again when it is over. The view also gives the time when its answer is over by itself, or None. A change is seen by everyone after this many seconds, for which browsers keep it too."""

    def decorate(view):
        def make() -> tuple[bytes, float]:
            response, until = view()
            left = until - datetime.now(timezone.utc) if until else timedelta.max
            return response.get_data(), time.monotonic() + left.total_seconds()

        @wraps(view)
        def answer():
            now, kept = time.monotonic(), _kept.get(view.__name__)
            if RENEWS in request.environ:
                # Before the answer, so that what is written meanwhile is found the next time.
                found = tuple(g.db.execute(select(*state)).one()) if state else ()
                if not kept or kept.state != found or kept.until <= now:
                    data, until = make()
                    kept = Kept(data, found, until, now)
                _kept[view.__name__] = kept._replace(seen=now)
            if kept and now - kept.seen < ALONE:
                data = kept.data
            else:
                data, _ = make()
            response = Response(data, mimetype="application/json")
            return for_a_while(response, seconds - LATE)

        return answer

    return decorate


def say_why(error: HTTPException):
    """Every refusal and failure as {"error": "..."}. Flask logs the reason of a failure, and the answer never has it."""
    message = "Internal server error" if error.code == 500 else error.description
    response = jsonify({"error": message})
    response.status_code = error.code or 500
    return response
