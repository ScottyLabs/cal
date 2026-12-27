"""Bad requests to the Google routes are 4xx and never reach Google."""

import pytest

from app.models.models import User
from tests.api.conftest import ALICE

BULK = "/api/google/calendar/events/bulk"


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


@pytest.mark.parametrize("body", ["{}", '{"calendarIds": "x"}'])
def test_bulk_without_calendar_ids_is_400(client, connected, google, bearer, body):
    resp = client.post(
        BULK, data=body, content_type="application/json", headers=bearer(**ALICE)
    )

    assert resp.status_code == 400
    assert resp.get_json() == {"error": "calendarIds must be a list"}
    assert google.requests == []
