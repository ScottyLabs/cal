"""What the picker of a place finds, and the walks."""

import json
import pathlib
from datetime import datetime, timezone

import pytest

from app.api import places
from app.models.models import Place, Walk
from scraper.campus import parse

MAPS = json.loads(
    (
        pathlib.Path(__file__).parents[1] / "scraper" / "fixtures" / "campus.json"
    ).read_text()
)


@pytest.fixture(autouse=True)
def campus(db):
    places.all_places.cache_clear()
    db.add_all(Place(**p) for p in parse(MAPS["buildings"], MAPS["search"]))
    db.commit()
    yield
    places.all_places.cache_clear()


@pytest.fixture
def find(client):
    def find(q):
        found = client.get("/api/places", query_string={"q": q}).get_json()
        return [place["text"] for place in found]

    return find


def test_what_an_answer_has(client):
    answer = client.get("/api/places?q=doherty%201212")
    assert answer.get_json() == [
        {
            "code": "DH-1212",
            "text": "DH 1212",
            "detail": "Doherty Hall, floor 1",
            "building": "DH",
        }
    ]
    assert answer.headers["Cache-Control"] == "public, max-age=600"


@pytest.mark.parametrize(
    ("q", "first"),
    [
        ("dh1212", "DH 1212"),
        ("1212 doherty hall", "DH 1212"),
        ("DHA302", "DH A302"),
        ("pca120", "PCA 120"),
        ("gates 4401", "Rashid Auditorium, GHC 4401"),
        ("gates and hillman", "Gates & Hillman Centers"),
        ("mcconomy", "McConomy Auditorium, CUC 121"),
        ("rangos 1", "Rangos 1, CUC 222C"),
        ("tepper", "Tepper Building"),
        ("uc", "Cohon University Center"),
        ("the cut", "The Cut"),
        ("gesling", "Gesling Stadium"),
    ],
)
def test_the_first_one_is_what_was_meant(find, q, first):
    assert find(q)[0] == first


def test_a_building_comes_before_its_rooms(find):
    assert find("doherty")[:2] == ["Doherty Hall", "DH 1209"]


def test_classrooms_come_before_rooms_that_may_be_offices(find):
    assert find("DH 12") == ["DH 1209", "DH 1212", "DH 1200"]


@pytest.mark.parametrize(
    "q", ["dohrty 1212", "dohertty 1212", "dohetry 1212", "dogerty 1212"]
)
def test_one_typo_is_forgiven(find, q):
    assert find(q) == ["DH 1212"]


@pytest.mark.parametrize("q", ["", " ", "-", "zoom", "dorty 1212", "DH 9999", "(["])
def test_nothing_is_guessed(find, q):
    assert find(q) == []


def test_at_most_eight(find):
    assert len(find("c")) == 8


def test_typing_does_not_ask_the_database(find, db):
    assert find("dh")
    db.query(Place).delete()
    db.commit()
    assert find("doh")


def test_nothing_is_not_kept(client, db):
    places.all_places.cache_clear()
    db.query(Place).delete()
    db.commit()
    for path in ("/api/places?q=dh", "/api/walks"):
        assert "Cache-Control" not in client.get(path).headers
    db.add(
        Place(
            code="DH",
            kind="building",
            name="Doherty Hall",
            building="DH",
            latitude=0,
            longitude=0,
        )
    )
    db.commit()
    assert client.get("/api/places?q=dh").get_json()


def test_walks_go_both_ways(client, db):
    asked_at = datetime.now(timezone.utc)
    db.add_all(
        Walk(start=start, end=end, meters=meters, asked_at=asked_at)
        for start, end, meters in (
            ("CUT", "DH", 200),
            ("DH", "TEP", 459),
            ("DH", "PC", None),
        )
    )
    db.commit()
    answer = client.get("/api/walks")
    assert answer.get_json() == {
        "CUT": {"DH": 200},
        "DH": {"CUT": 200, "TEP": 459},
        "TEP": {"DH": 459},
    }
    assert answer.headers["Cache-Control"] == "public, max-age=86400"
