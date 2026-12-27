import copy
import json
import pathlib
from datetime import date, datetime, timedelta, timezone

import pytest
import requests

from app.models.models import Place, Walk
from scraper import campus
from scraper.campus import parse

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
# Real answers, saved Dec 27 2026, but for the names of people.
MAPS = json.loads((FIXTURES / "campus.json").read_text())
CUT = campus.OUTDOORS["CUT"][-1]
NOW = datetime.now(timezone.utc)


@pytest.fixture
def maps():
    return copy.deepcopy(MAPS)


def rooms_of(maps):
    places = parse(maps["buildings"], maps["search"])
    return {p["code"]: p for p in places if p["kind"] == "room"}


def test_rooms_where_people_can_meet(maps):
    rooms = rooms_of(maps)
    # No stairs, elevators, locker rooms, or numbers that the web app cannot read.
    assert set(rooms) == {
        *("CUC-121", "CUC-180", "CUC-222C"),
        *("DH-1200", "DH-1209", "DH-1212", "DH-2315", "DH-A302"),
        *("GHC-4201", "GHC-4401", "GHC-7002", "PCA-120", "TEP-1101"),
    }
    assert rooms["GHC-4401"] == {
        "code": "GHC-4401",
        "kind": "room",
        "name": "Rashid Auditorium",
        "type": "Auditorium",
        "building": "GHC",
        "floor": "4",
        "latitude": pytest.approx(40.4436, abs=0.001),
        "longitude": pytest.approx(-79.9445, abs=0.001),
        "door": None,
    }
    assert rooms["CUC-180"]["name"] == "Kirr Commons"
    assert rooms["DH-A302"]["floor"] == "A"


def test_no_names_of_people(maps):
    # One is an office. The other is too, but CMU Maps does not say so.
    assert rooms_of(maps)["GHC-7002"]["name"] is None
    assert "Jane" not in str(parse(maps["buildings"], maps["search"]))


def test_buildings_that_have_a_name_of_their_own(maps):
    places = parse(maps["buildings"], maps["search"])
    codes = {p["code"] for p in places if p["kind"] == "building"}
    assert codes == {"DH", "CUC", "GHC", "TEP", "PC", "PCA", "CLY"}


def test_no_rooms_is_an_error(maps):
    with pytest.raises(RuntimeError, match="no rooms"):
        parse(maps["buildings"], [])


class FakeMaps:
    """CMU Maps with ways of 100 meters, and none out of the Posner Center."""

    def __init__(self, maps):
        self.maps = maps
        self.asked = []
        self.broken_after = None

    def fetch(self, url, params: dict = {}):
        page = url.removeprefix(campus.URL)
        if page != "/path/public":
            return Answer(self.maps[page.strip("/")])
        if len(self.asked) == self.broken_after:
            raise requests.ConnectTimeout("no answer")
        self.asked.append((params["start"], params["end"]))
        if params["start"] == "PC":
            error = requests.HTTPError(response=requests.Response())
            error.response._content = b'{"details":"No path found"}'
            raise error
        return Answer({"Fastest": {"path": {**self.maps["way"], "distance": 99.7}}})


class Answer:
    def __init__(self, data):
        self.json = lambda: data


@pytest.fixture
def site(db, maps, mocker):
    site = FakeMaps(maps)
    mocker.patch.object(campus, "fetch", site.fetch)
    mocker.patch.object(campus, "get_session", return_value=db)
    mocker.patch.object(db, "close")
    return site


@pytest.fixture
def run(db, site, agent_run):
    def run():
        site.asked.clear()
        for part in campus.read(date.today()):
            campus.save(db, agent_run("campus"), part)
        db.expire_all()

    return run


def test_a_door_is_where_the_way_gets_outside(db, site, run):
    run()
    doors = {place.code: place.door for place in db.query(Place)}
    assert doors["DH"] == "40.4422973,-79.943899"
    assert doors["PC"] is None
    assert ("DH", CUT) in site.asked


def test_every_walk_is_asked_for_once(db, site, run):
    run()
    # Six buildings with a door, and the places outdoors.
    count = 6 + len(campus.OUTDOORS)
    walks = db.query(Walk).all()
    assert len(walks) == count * (count - 1) / 2
    assert all(w.start < w.end and w.meters == 100 for w in walks)


def test_a_kill_loses_at_most_one_portion_of_walks(db, site, agent_run):
    parts = campus.read(date.today())
    campus.save(db, agent_run(), next(parts))
    assert db.query(Place).count() > 20 and len(site.asked) == 0
    campus.save(db, agent_run(), next(parts))
    campus.save(db, agent_run(), next(parts))
    assert db.query(Walk).count() == campus.PORTION
    assert len(site.asked) == 7 + campus.PORTION


def test_a_walk_that_does_not_exist_is_remembered(db, site, run, mocker):
    find_way = campus.find_way
    mocker.patch.object(
        campus,
        "find_way",
        lambda start, end: (
            None if start == "CLY" and end != CUT else find_way(start, end)
        ),
    )
    run()
    [walk] = db.query(Walk).filter_by(start="CLY", end="DH")
    assert walk.meters is None


def test_the_next_run_goes_on_with_what_is_missing_and_then_the_oldest(db, site, run):
    doors = 7
    site.broken_after = doors + 20
    run()
    first = {(w.start, w.end) for w in db.query(Walk)}
    assert len(first) == 20
    run()
    second = {(w.start, w.end) for w in db.query(Walk)}
    assert len(second) == 40

    site.broken_after = None
    run()
    oldest = db.query(Walk).filter_by(start="CUC", end="DH")
    oldest.update({"asked_at": NOW - timedelta(days=400)})
    db.flush()
    site.broken_after = doors + 1
    run()
    assert oldest.one().asked_at > NOW - timedelta(days=1)


def test_there_is_a_limit_to_how_long_it_asks(db, site, run, mocker):
    mocker.patch.object(campus, "ASK_FOR", -1)
    run()
    assert db.query(Walk).count() == 0
    assert db.query(Place).count() > 20


def test_much_less_than_before_is_not_believed(db, site, run):
    run()
    before = db.query(Place).count()
    site.maps["search"] = [r for r in site.maps["search"] if "DH" in r["nameWithSpace"]]
    with pytest.raises(RuntimeError, match=f"had {before}"):
        run()
    assert not site.asked
    assert db.query(Place).count() == before


def test_a_building_that_is_gone_takes_its_walks_along(db, site, run):
    run()
    del site.maps["buildings"]["CLY"]
    run()
    assert db.get(Place, "CLY") is None
    assert not db.query(Walk).filter_by(start="CLY").count()
