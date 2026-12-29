import json

import pytest
import requests
from flask import g

from app.api import scans
from app.services import ai
from tests.pictures import jpeg

JPEG = jpeg()
SAYS = {
    "title": " Origami Night ",
    "date": "2027-01-21",
    "start_time": "18:30",
    "end_time": "8 PM",
    "weekly": False,
    "location": "Doherty Hall 1212",
    "description": "Free food",
    "kinds": ["food"],
}


@pytest.fixture
def gateway(monkeypatch):
    """Answers with `says`, and keeps what it was asked."""
    monkeypatch.setenv("LITELLM_BASE_URL", "https://ai.test/")
    monkeypatch.setenv("LITELLM_API_KEY", "secret")

    class Gateway:
        says: dict | str = SAYS
        status = 200
        asked: list = []

    def post(url, **request):
        Gateway.asked.append((url, request))
        text = (
            Gateway.says if isinstance(Gateway.says, str) else json.dumps(Gateway.says)
        )
        response = requests.Response()
        response.status_code = Gateway.status
        response._content = json.dumps(
            {"choices": [{"message": {"content": text}}]}
        ).encode()
        return response

    Gateway.asked = []
    monkeypatch.setattr(ai.requests, "post", post)
    return Gateway


@pytest.fixture
def scan(client, bearer):
    return lambda body=JPEG: client.post("/api/flyers", data=body, headers=bearer())


def test_what_a_flyer_says(gateway, scan):
    resp = scan()
    assert resp.status_code == 200
    # A time that is not on a clock is left for the person to fill in.
    assert resp.get_json() == {**SAYS, "title": "Origami Night", "end_time": ""}
    url, request = gateway.asked[0]
    assert url == "https://ai.test/chat/completions"
    assert request["headers"]["Authorization"] == "Bearer secret"


def test_long_text_and_a_wrong_day(gateway, scan):
    gateway.says = {
        "title": "x" * 900,
        "date": "next Friday",
        "weekly": "yes",
        "kinds": "all",
    }
    flyer = scan().get_json()
    assert len(flyer["title"]) == 200
    assert (flyer["date"], flyer["weekly"], flyer["location"]) == ("", False, "")
    assert flyer["kinds"] == []


def test_a_picture_of_something_else(gateway, scan):
    gateway.says = {**SAYS, "title": ""}
    assert scan().status_code == 422


def test_only_pictures(gateway, scan):
    assert scan(b"%PDF-1.7").status_code == 400
    assert scan(JPEG + b"0" * scans.MAX_BYTES).status_code == 413
    assert gateway.asked == []


@pytest.mark.parametrize("broken", [{"status": 503}, {"says": "Sorry"}, {"says": "[]"}])
def test_the_gateway_fails(gateway, scan, broken):
    for name, value in broken.items():
        setattr(gateway, name, value)
    assert scan().status_code == 503


def test_without_a_key(gateway, scan, monkeypatch):
    monkeypatch.delenv("LITELLM_API_KEY")
    assert scan().status_code == 503


def test_so_many_a_day(gateway, scan, monkeypatch):
    monkeypatch.setattr(scans, "A_DAY", 1)
    assert [scan().status_code, scan().status_code] == [200, 429]
    assert len(gateway.asked) == 1


def test_one_at_a_time_and_only_a_few_at_once(
    gateway, client, bearer, scan, monkeypatch
):
    answers = []

    def slow(jpeg):
        assert not g.db.in_transaction()
        answers.append(scan().status_code)
        if len(answers) == 1:
            other = bearer(sub="kc-other", email="other@andrew.cmu.edu")
            client.post("/api/flyers", data=JPEG, headers=other)
        else:
            third = bearer(sub="kc-third", email="third@andrew.cmu.edu")
            answers.append(
                client.post("/api/flyers", data=JPEG, headers=third).status_code
            )
        return SAYS

    monkeypatch.setattr(scans, "read_flyer", slow)
    monkeypatch.setattr("app.api.request.MOST_AT_ONCE", 2)
    assert scan().status_code == 200
    assert answers == [429, 429, 503]
    # The next one is welcome.
    assert scan().status_code == 200
