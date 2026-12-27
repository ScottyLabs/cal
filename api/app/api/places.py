"""Where on campus an event can be, and how far it is from there."""

import re
import time
import unicodedata
from functools import lru_cache
from typing import NamedTuple

from flask import Blueprint, g, jsonify, request
from sqlalchemy import select

from app.api.request import for_a_while
from app.models.models import Place, Walk
from app.utils.auth import public

places_bp = Blueprint("places", __name__)

HOUR = 3600
MOST = 8
MAX_TERM_LENGTH = 100
# What people also call them.
ALSO = {"CUC": "UC", "MM": "MMCH", "TEP": "Tepper Quad"}


class Found(NamedTuple):
    answer: dict
    # The words of its own name, and all that find it, with those of its building.
    own: frozenset[str]
    words: frozenset[str]
    # Of two that fit as well, the lower one is first.
    order: tuple


def to_words(text: str) -> list[str]:
    """ "Millie's Caf\u00e9" is ["millies", "cafe"]."""
    text = unicodedata.normalize("NFD", text.lower().replace("&", " and "))
    return re.findall(r"[a-z0-9]+", re.sub("[\u0300-\u036f'\u2019]", "", text))


@lru_cache(maxsize=1)
def all_places(hour: int) -> list[Found]:
    """Kept for the hour, so that a letter that someone types asks nothing of the database."""
    places = g.db.scalars(select(Place)).all()
    buildings = {p.code: p.name for p in places if p.kind == "building"}
    return [_found(place, buildings) for place in places]


def _found(place: Place, buildings: dict[str, str | None]) -> Found:
    own = to_words(place.name or "")
    if place.kind != "room":
        text, detail = place.name, place.building or "Outdoors"
        words = to_words(f"{place.code} {ALSO.get(place.code, '')}")
        own += words if place.kind == "building" else []
        words, order = own, (0, text)
    else:
        number = place.code.partition("-")[2]
        # The number is always there, because the web app knows only some rooms by name.
        text = f"{place.building} {number}"
        if place.name:
            text = f"{place.name}, {text}"
        building = buildings[place.building or ""]
        detail = f"{building}, floor {place.floor}"
        words = own + to_words(
            f"{number} {place.building} {building} {ALSO.get(place.building or '', '')}"
        )
        # Rooms that are known to be for something come before what may be an office.
        order = (1, not place.name, not place.type, len(number), number)
    answer = {
        "code": place.code,
        "text": text,
        "detail": detail,
        "building": place.building,
    }
    return Found(answer, frozenset(own), frozenset(words), order)


def find_places(places: list[Found], q: str) -> list[dict]:
    with_rooms = {p.answer["building"].lower() for p in places if p.order[0] == 1}
    codes = "|".join(sorted(with_rooms, key=len, reverse=True))
    # "dh1212" is "dh 1212", and "pca120" is not "pc a120".
    q = re.sub(rf"\b({codes})(?=(ll|[a-m])?\d)", r"\1 ", q.lower())
    typed = to_words(q)
    if not typed:
        return []
    fits = _fitting(places, typed)
    if not fits:
        names = sorted(set().union(*(p.own for p in places if p.order[0] == 0)))
        fits = _fitting(places, [_spelled(word, names) for word in typed])
    return [place.answer for place in fits[:MOST]]


def _fitting(places: list[Found], typed: list[str]) -> list[Found]:
    """Those in which every word starts a word."""

    def starts(words: frozenset[str]) -> int:
        return sum(any(word.startswith(t) for word in words) for t in typed)

    def rank(place: Found) -> tuple:
        whole = sum(t in place.words for t in typed)
        return (place.order[0], -starts(place.own), -whole, place.order)

    return sorted((p for p in places if starts(p.words) == len(typed)), key=rank)


def _spelled(typed: str, names: list[str]) -> str:
    """The word that was meant, if one letter is wrong, missing, too many or swapped with the next. The first letter is right, and short words are too much alike."""
    if len(typed) < 4 or not typed.isalpha():
        return typed
    if any(name.startswith(typed) for name in names):
        return typed
    return next((name for name in names if _one_typo(typed, name)), typed)


def _one_typo(typed: str, name: str) -> bool:
    same = 0
    while same < min(len(typed), len(name)) and typed[same] == name[same]:
        same += 1
    a, b = typed[same:], name[same:]
    return same > 0 and (
        b[1:].startswith(a[1:])
        or b.startswith(a[1:])
        or b[1:].startswith(a)
        or (a[:2] == b[1::-1] and b[2:].startswith(a[2:]))
    )


@places_bp.get("/places")
@public
def places():
    """Buildings, rooms and lawns for what someone types as the place of an event, best first. `text` is what the event then says."""
    q = request.args.get("q", "")[:MAX_TERM_LENGTH]
    known = all_places(int(time.time() // HOUR))
    if not known:
        # The scraper has not been here yet.
        all_places.cache_clear()
        return jsonify([])
    return for_a_while(jsonify(find_places(known, q)), 600)


@places_bp.get("/walks")
@public
def walks():
    """Meters between buildings and outdoor places, as {"DH": {"TEP": 460}}, both ways. What is not in it is not known."""
    meters: dict[str, dict[str, int]] = {}
    for walk in g.db.scalars(select(Walk).where(Walk.meters.is_not(None))):
        meters.setdefault(walk.start, {})[walk.end] = walk.meters
        meters.setdefault(walk.end, {})[walk.start] = walk.meters
    answer = jsonify(meters)
    return for_a_while(answer, 24 * HOUR) if meters else answer
