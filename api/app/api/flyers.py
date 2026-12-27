"""Reads the flyer of an event for the form of a new one."""

import logging
from collections import Counter
from datetime import date

from flask import Blueprint, abort, jsonify, request

from app.services.ai import Unavailable
from app.services.flyer import read_flyer
from app.utils.auth import me

log = logging.getLogger(__name__)

flyers_bp = Blueprint("flyers", __name__)

# The web app makes them smaller before it sends them.
MAX_BYTES = 3 * 1024 * 1024
JPEG = b"\xff\xd8\xff"

# The money for this is shared by everyone. Counted by each worker, so it is a bit more than this.
A_DAY = 20
_today: tuple[date, Counter[int]] = (date.min, Counter())


def _count(user_id: int) -> int:
    global _today
    if _today[0] != date.today():
        _today = (date.today(), Counter())
    _today[1][user_id] += 1
    return _today[1][user_id]


@flyers_bp.post("/flyers")
def read():
    """A JPEG as the body. Answers with what it says, and keeps nothing."""
    if (request.content_length or 0) > MAX_BYTES:
        abort(413, "The picture is too large")
    jpeg = request.get_data(cache=False)
    if not jpeg.startswith(JPEG):
        abort(400, "Body must be a JPEG")
    if _count(me().id) > A_DAY:
        abort(429, f"You can scan {A_DAY} flyers a day")
    try:
        flyer = read_flyer(jpeg)
    except Unavailable:
        log.exception("Could not read a flyer")
        abort(503, "Flyers can't be read right now")
    if flyer is None:
        abort(422, "This is not the flyer of an event")
    return jsonify(flyer)
