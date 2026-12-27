import pytest

from app.models.models import Feedback
from tests.api.conftest import ALICE, SITE_ADMIN

URL = "/api/feedback"


@pytest.mark.parametrize("sent", ["Room is wrong", "  Room is wrong\n", "x" * 2000])
def test_feedback_is_saved_with_its_author_and_page(client, world, bearer, db, sent):
    body = {"message": sent, "page": "/explore"}

    resp = client.post(URL, json=body, headers=bearer(**ALICE))

    assert resp.status_code == 204
    row = db.query(Feedback).one()
    assert (row.user_id, row.message, row.page) == (
        world["alice"],
        sent.strip(),
        "/explore",
    )
    assert row.created_at is not None


@pytest.mark.parametrize(
    "body",
    [
        {"page": "/"},
        {"message": "", "page": "/"},
        {"message": " \n", "page": "/"},
        {"message": 5, "page": "/"},
        {"message": "x" * 2001, "page": "/"},
        {"message": "Room is wrong"},
    ],
)
def test_bad_feedback_is_rejected(client, world, bearer, db, body):
    resp = client.post(URL, json=body, headers=bearer(**ALICE))

    assert resp.status_code == 400
    assert db.query(Feedback).count() == 0


def test_feedback_requires_a_token(client, world):
    resp = client.post(URL, json={"message": "Room is wrong", "page": "/"})

    assert resp.status_code == 401


def test_site_admins_read_feedback_and_finish_it(client, world, bearer):
    sent = {"message": "Wrong room", "page": "/events/5"}
    client.post("/api/feedback", json=sent, headers=bearer(**ALICE))
    assert client.get("/api/feedback", headers=bearer(**ALICE)).status_code == 403

    admin = {"headers": bearer(**SITE_ADMIN)}
    [found] = client.get("/api/feedback", **admin).get_json()
    assert (found["message"], found["page"]) == ("Wrong room", "/events/5")
    assert found["email"] == ALICE["email"]

    path = f"/api/feedback/{found['id']}/done"
    assert client.post(path, headers=bearer(**ALICE)).status_code == 403
    assert client.post(path, **admin).status_code == 204
    assert client.get("/api/feedback", **admin).get_json() == []
