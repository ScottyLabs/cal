"""Reads pictures: the flyer of an event for the form of a new one, and someone's class schedule."""

import logging
from collections import Counter
from collections.abc import Callable
from datetime import date
from typing import TypeVar

from flask import Blueprint, abort, g, jsonify, request

from app.api.request import one_at_a_time
from app.models.schedule import find_schedule
from app.services import class_schedule
from app.services.ai import Unavailable
from app.services.flyer import read_flyer
from app.utils.auth import me

log = logging.getLogger(__name__)
T = TypeVar("T")

scans_bp = Blueprint("scans", __name__)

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


def _read(reader: Callable[[bytes], T]) -> T:
    """What `reader` finds in the JPEG that is the body. It is not kept."""
    if (request.content_length or 0) > MAX_BYTES:
        abort(413, "The picture is too large")
    jpeg = request.get_data(cache=False)
    if not jpeg.startswith(JPEG):
        abort(400, "Body must be a JPEG")
    if _count(me().id) > A_DAY:
        abort(429, f"You can scan {A_DAY} pictures a day")
    try:
        with one_at_a_time():
            return reader(jpeg)
    except Unavailable:
        log.exception("Could not read a picture")
        abort(503, "Pictures can't be read right now")


@scans_bp.post("/flyers")
def scan_flyer():
    """What it says. Nothing is saved."""
    flyer = _read(read_flyer)
    if flyer is None:
        abort(422, "This is not the flyer of an event")
    return jsonify(flyer)


@scans_bp.post("/schedules/<int:schedule_id>/scan")
def scan_schedule(schedule_id: int):
    """Adds the courses in the picture, with their sections. Those that are `missing` are not offered."""
    db = g.db
    schedule = find_schedule(db, me(), schedule_id)
    if not schedule:
        abort(404, "Schedule not found")
    seen = _read(class_schedule.read)
    try:
        result = class_schedule.add(db, schedule, seen)
    except class_schedule.OtherSemester as error:
        abort(409, str(error))
    if not any(result.values()):
        abort(422, "There are no courses in this picture")
    db.commit()
    return jsonify(result)
