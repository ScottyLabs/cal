import pytest

from tests.api.conftest import BOB


@pytest.mark.parametrize("data", ["hello", "{", "[]", ""])
@pytest.mark.parametrize(
    "method, path",
    [
        ("POST", "/api/events"),
        ("POST", "/api/organizations/{org1}/calendars"),
        ("PATCH", "/api/events/{ev1}"),
        ("PUT", "/api/calendar/going"),
    ],
)
def test_body_must_be_a_json_object(client, world, bearer, method, path, data):
    resp = client.open(
        path.format(**world),
        method=method,
        data=data,
        content_type="application/json",
        headers=bearer(**BOB),
    )

    assert resp.status_code == 400
    assert resp.get_json() == {"error": "Body must be a JSON object"}


def test_body_without_a_json_content_type(client, world, bearer):
    resp = client.post("/api/events", data="hello", headers=bearer(**BOB))

    assert resp.status_code == 400


@pytest.mark.parametrize(
    "link", [{}, {"url": "https://x.test/a.ics"}, {"category_id": 1}, {"url": 5}]
)
def test_a_link_needs_an_address_and_a_category(client, world, bearer, link):
    path = f"/api/organizations/{world['org1']}/calendars"
    resp = client.post(path, json=link, headers=bearer(**BOB))

    assert resp.status_code == 400
    assert resp.get_json() == {"error": "Missing url or category_id"}
