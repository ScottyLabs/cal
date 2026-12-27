import pytest

from tests.api.conftest import BOB


@pytest.mark.parametrize("data", ["{", "[]", ""])
def test_body_must_be_a_json_object(client, world, bearer, data):
    resp = client.post(
        "/api/events",
        data=data,
        content_type="application/json",
        headers=bearer(**BOB),
    )

    assert resp.status_code == 400
    assert resp.get_json() == {"error": "Body must be a JSON object"}


def test_a_link_needs_an_address(client, world, bearer):
    link = {"category_id": 1}
    path = f"/api/organizations/{world['org1']}/calendars"
    resp = client.post(path, json=link, headers=bearer(**BOB))

    assert resp.status_code == 400
    assert resp.get_json() == {"error": "Missing url"}


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", "events", {"start_datetime": "0001-01-01T00:00:00Z"}),
        ("POST", "events", {"end_datetime": "9999-12-31T23:59:00Z"}),
        ("POST", "events", {"repeats": {"frequency": "WEEKLY", "count": True}}),
        ("PATCH", "organizations/{org1}/people/{carol}", {"category_id": "abc"}),
    ],
)
def test_what_the_database_cannot_have(client, world, bearer, method, path, body):
    event = {
        "title": "Board games",
        "location": "",
        "start_datetime": "2027-02-02T18:00:00Z",
        "end_datetime": "2027-02-02T19:00:00Z",
        "event_timezone": "America/New_York",
    }
    resp = client.open(
        f"/api/{path.format(**world)}",
        method=method,
        json={**event, **body},
        headers=bearer(**BOB),
    )
    assert resp.status_code == 400
