import pytest

from app.models.models import Feedback
from tests.api.conftest import ALICE

URL = "/api/users/feedback"


@pytest.mark.parametrize("sent", ["Room is wrong", "  Room is wrong\n", "x" * 2000])
def test_feedback_is_saved_with_its_author_and_page(client, world, bearer, db, sent):
    body = {"message": sent, "page": "/explore"}

    resp = client.post(URL, json=body, headers=bearer(**ALICE))

    assert resp.status_code == 201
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
