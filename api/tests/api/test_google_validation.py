"""What the web app asks of the events in Google."""

import pytest

from app.models.models import User
from tests.api.conftest import ALICE

WEEK = "?start=2027-01-23&end=2027-02-01"
BULK = f"/api/google/calendar/events/bulk{WEEK}"


@pytest.fixture
def connected(client, world, google, db):
    db.get(User, world["alice"]).calendar_id = "calendar"
    db.commit()
    google.calendars["calendar"] = {}
    with client.session_transaction() as session:
        session["credentials"] = {
            "token": "t",
            "refresh_token": "r",
            "expiry": "2099-01-01T00:00:00Z",
        }


def test_bulk_without_calendar_ids_is_400(client, connected, google, bearer):
    resp = client.post(BULK, json={"calendarIds": "x"}, headers=bearer(**ALICE))

    assert resp.status_code == 400
    assert resp.get_json() == {"error": "calendarIds must be a list"}
    assert google.requests == []


def test_what_takes_no_time_is_told_apart(client, connected, google, bearer):
    def event(id_: str, **more) -> dict:
        return {
            "id": id_,
            "start": {"dateTime": "2027-01-25T15:00:00Z"},
            "end": {"dateTime": "2027-01-25T16:00:00Z"},
            "htmlLink": f"https://calendar.google.com/{id_}",
            **more,
        }

    said = {"email": "alice@andrew.cmu.edu", "self": True}
    events = [
        event("lunch", attendees=[{**said, "responseStatus": "accepted"}]),
        event("declined", attendees=[{**said, "responseStatus": "declined"}]),
        event("free", transparency="transparent"),
    ]
    google.calendars["calendar"] = {each["id"]: each for each in events}
    resp = client.post(
        BULK, json={"calendarIds": ["calendar", "gone"]}, headers=bearer(**ALICE)
    )

    found = resp.get_json()
    assert [(each["id"], each["busy"]) for each in found["events"]] == [
        ("lunch", True),
        ("free", False),
    ]
    assert found["events"][0]["link"] == "https://calendar.google.com/lunch"
    assert found["failed"] == ["gone"]
