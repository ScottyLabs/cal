import pytest

from app.models.models import EventTag
from tests.api.conftest import BOB


@pytest.mark.parametrize("data", ["hello", "{", "[]", ""])
@pytest.mark.parametrize(
    "method, path",
    [
        ("POST", "/api/events/create_event"),
        ("POST", "/api/events/read_gcal_link"),
        ("PATCH", "/api/events/{ev1}"),
        ("POST", "/api/events/user_saved_events"),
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
    resp = client.post("/api/events/create_event", data="hello", headers=bearer(**BOB))

    assert resp.status_code == 400


@pytest.mark.parametrize("ids", [{}, {"org_id": "x"}, {"org_id": None}])
def test_read_gcal_link_ids(client, world, bearer, ids):
    resp = client.post(
        "/api/events/read_gcal_link",
        json={
            "gcal_link": "https://x.test/a.ics",
            "category_id": world["cat1"],
            **ids,
        },
        headers=bearer(**BOB),
    )

    assert resp.status_code == 400
    assert "org" in resp.get_json()["error"]


def test_patch_tags(client, world, db, bearer):
    def patch(tags):
        return client.patch(
            f"/api/events/{world['ev1']}",
            json={"updated_event": {"title": "x"}, "updated_tags": tags},
            headers=bearer(**BOB),
        )

    resp = patch(["a"])
    assert resp.status_code == 400
    assert "updated_tags" in resp.get_json()["error"]

    assert patch([{"name": "a"}]).status_code == 200
    assert db.query(EventTag).filter_by(event_id=world["ev1"]).count() == 1

    assert patch([]).status_code == 200
    assert db.query(EventTag).filter_by(event_id=world["ev1"]).count() == 0
