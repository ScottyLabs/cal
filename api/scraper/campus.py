"""Buildings, rooms and how far it is between them, from https://cmumaps.com."""

import logging
import re
import time
from collections import Counter
from collections.abc import Iterator
from datetime import date, datetime, timezone
from itertools import islice
from typing import Any

import requests
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.models.models import AgentRun, Place, Walk
from app.services.db import get_session
from scraper.text import read_each
from scraper.web import fetch

log = logging.getLogger(__name__)

URL = "https://api.cmumaps.com"
# For how many seconds one run asks for walks. The next run goes on.
ASK_FOR = 600
# Walks that are saved at once.
PORTION = 25

# CMU Maps has none. The middle of each is from OpenStreetMap, and then comes the nearest point on a path that CMU Maps knows.
OUTDOORS = {
    "CUT": ("The Cut", 40.443299, -79.942992, "40.4430463,-79.9426561"),
    "FENCE": ("The Fence", 40.442247, -79.943441, "40.4423536,-79.9436904"),
    "GESLING": ("Gesling Stadium", 40.443219, -79.940203, "40.4427725,-79.9404264"),
    "LAWN": ("CFA Lawn", 40.441766, -79.943528, "40.4419312,-79.9439144"),
    "MALL": ("The Mall", 40.442134, -79.945310, "40.4422077,-79.945262"),
    "DITCH": ("Donner Ditch", 40.442308, -79.940619, "40.4424784,-79.9405381"),
}
# "Fifth and Clyde House" reads as Clyde House, which is another one.
UNCLEAR = {"FCL"}
# The names of offices are those of people, and nobody meets in the others.
NOT_TO_MEET = {
    "corridor",
    "elevator",
    "inaccessible",
    "office",
    "operational",
    "ramp",
    "restroom",
    "stairs",
    "storage",
    "vestibule",
}
_NOT_TO_MEET = re.compile(
    r"\b(Baler|Closet|Coat|Copy|Kitchenette|Locker|Pantry)\b", re.IGNORECASE
)
# Many offices are not marked as one, so without a type a name has to say that it is a room.
_ROOM_NAME = re.compile(
    r"\b(Room|Auditorium|Chapel|Classroom|Club|Commons|Gym|Hub|Lab|Lobby|Lounge|Studio|Theater)\b"
)
# "1212", "A302" or "LL89A". The web app does not know others, like "4N201", as a room.
_NUMBER = re.compile(r"(LL|[A-FM]|\d)\d{2,4}[A-Z]{0,2}")


def read(today: date) -> Iterator[tuple[list[dict], list[dict]]]:
    """All places, first with the doors we know and then with those of today. Then the walks there is time for, in portions."""
    buildings = fetch(f"{URL}/buildings").json()
    # It has no list of rooms, but the code of a building finds all that are in it.
    search = {"query": ",".join(buildings), "n": 20000}
    places = parse(buildings, fetch(f"{URL}/search", params=search).json())
    with get_session() as db:
        doors = {
            code: door for code, door in db.execute(select(Place.code, Place.door))
        }
        asked = {(w.start, w.end): w.asked_at for w in db.scalars(select(Walk))}
    if len(places) < len(doors) * 0.8:
        raise RuntimeError(f"CMU Maps has {len(places)} places and had {len(doors)}")
    with_doors = [place for place in places if place["kind"] == "building"]
    for place in with_doors:
        place["door"] = doors.get(place["code"])
    yield places, []
    for place in with_doors:
        place["door"] = find_door(place["code"])
    yield places, []
    walks = ask_walks(places, asked)
    while portion := list(islice(walks, PORTION)):
        yield [], portion


def parse(buildings: dict[str, dict], found: list[dict]) -> list[dict]:
    known, _ = read_each([*buildings.items()], _building, "buildings of CMU Maps")
    names = Counter(place["name"] for place, _ in known)
    floors = {place["code"]: floors for place, floors in known}
    places = {
        code: _place(
            code,
            "outdoor",
            {"latitude": latitude, "longitude": longitude},
            name=name,
            door=door,
        )
        for code, (name, latitude, longitude, door) in OUTDOORS.items()
    }
    for place, _ in known:
        code, name = place["code"], place["name"]
        # Not "407 S. Craig", and not the six that are all called "Greek Quad".
        if not (name[0].isdigit() or names[name] > 1 or code in UNCLEAR):
            places[code] = place
    rooms = [room for room in found if room.get("type") == "room"]
    rooms, _ = read_each(rooms, _room, "rooms of CMU Maps")
    if not any(rooms):
        raise RuntimeError("There are no rooms on CMU Maps")
    for room in rooms:
        # The web app only knows a room on a floor that has a plan.
        if not room or room["floor"] not in floors.get(room["building"], ()):
            continue
        # A few are listed twice, and then one of them may have a name.
        if room["name"] or room["code"] not in places:
            places[room["code"]] = room
    return list(places.values())


def _building(row: tuple[str, dict]) -> tuple[dict[str, Any], list[str]]:
    """And its floors that have a plan."""
    code, building = row
    at = {
        "latitude": building["labelLatitude"],
        "longitude": building["labelLongitude"],
    }
    place = _place(code, "building", at, name=building["name"], building=code)
    return place, building["floors"]


def _place(code: str, kind: str, at: dict[str, float], **rest) -> dict[str, Any]:
    return {
        "code": code,
        "kind": kind,
        "name": None,
        "type": None,
        "building": None,
        "floor": None,
        "latitude": at["latitude"],
        "longitude": at["longitude"],
        "door": None,
        **rest,
    }


def _room(room: dict) -> dict[str, Any] | None:
    building, _, number = room["nameWithSpace"].partition(" ")
    match = _NUMBER.fullmatch(number)
    type = room["roomType"].strip()
    if not match or type.lower() in NOT_TO_MEET or _NOT_TO_MEET.search(room["alias"]):
        return None
    if type.lower() == "default":
        type = ""
    # "Rashid, Rashid Auditorium" are two names of the same.
    name = max((alias.strip() for alias in room["alias"].split(",")), key=len)
    if not type and not _ROOM_NAME.search(name):
        name = ""
    return _place(
        f"{building}-{number}",
        "room",
        room["labelPosition"],
        name=name or None,
        type=type or None,
        building=building,
        floor=match[1],
    )


def find_way(start: str, end: str) -> dict | None:
    """The shortest one, or nothing if CMU Maps knows none."""
    try:
        ways = fetch(f"{URL}/path/public", params={"start": start, "end": end}).json()
    except requests.HTTPError as error:
        if error.response is not None and "No path found" in error.response.text:
            return None
        raise
    return ways["Fastest"]["path"]


def find_door(code: str) -> str | None:
    """Where the way from the building to the middle of campus gets outside. CMU Maps shows the way into most buildings only to people who are signed in there, and the way to a door to everyone."""
    way = find_way(code, OUTDOORS["CUT"][-1])
    for point in way["path"] if way else ():
        if (point.get("floor") or {}).get("buildingCode") == "outside":
            at = point["coordinate"]
            return f"{at['latitude']},{at['longitude']}"
    return None


def ask_walks(
    places: list[dict], asked: dict[tuple[str, str], datetime]
) -> Iterator[dict]:
    """First the walks that were never asked for, from those between the buildings with the most rooms on, and then the oldest."""
    rooms = Counter(p["building"] for p in places if p["kind"] == "room")
    ends = {p["code"]: p["door"] for p in places if p["door"]}
    codes = sorted(ends, key=lambda code: (code not in OUTDOORS, -rooms[code], code))
    pairs = [(min(a, b), max(a, b)) for i, b in enumerate(codes) for a in codes[:i]]
    never = datetime.min.replace(tzinfo=timezone.utc)
    pairs.sort(key=lambda pair: asked.get(pair, never))

    stop = time.monotonic() + ASK_FOR
    for start, end in pairs:
        if time.monotonic() > stop:
            return
        try:
            way = find_way(ends[start] if start in OUTDOORS else start, ends[end])
        except requests.RequestException as error:
            log.warning("CMU Maps stopped answering: %s", error)
            return
        yield {
            "start": start,
            "end": end,
            "meters": round(way["distance"]) if way else None,
            "asked_at": datetime.now(timezone.utc),
        }


def save(db: Session, run: AgentRun, found: tuple[list[dict], list[dict]]) -> None:
    places, walks = found
    if places:
        db.execute(delete(Place))
        db.add_all(Place(**place) for place in places)
        codes = [place["code"] for place in places if place["kind"] != "room"]
        db.execute(
            delete(Walk).where(or_(Walk.start.not_in(codes), Walk.end.not_in(codes)))
        )
        run.numbers = {"found": len(places)}
    for walk in walks:
        db.merge(Walk(**walk))
    db.flush()
