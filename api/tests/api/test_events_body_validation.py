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


@pytest.mark.parametrize("link", [{"url": "https://x.test/a.ics"}, {"category_id": 1}])
def test_a_link_needs_an_address_and_a_category(client, world, bearer, link):
    path = f"/api/organizations/{world['org1']}/calendars"
    resp = client.post(path, json=link, headers=bearer(**BOB))

    assert resp.status_code == 400
    assert resp.get_json() == {"error": "Missing url or category_id"}
