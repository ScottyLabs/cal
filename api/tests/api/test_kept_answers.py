"""What is the same for everyone is made once and then kept, in production. Against Postgres, as the lists are."""

import pytest
from flask import Flask
from sqlalchemy.orm import sessionmaker

from app.api import request as kept
from app.api.request import RENEWED_EVERY
from app.services.warming import PATHS, warm_up
from tests.api.conftest import ALICE


@pytest.fixture
def session_factory(engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        yield sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
        transaction.rollback()


@pytest.fixture
def clock(monkeypatch):
    """The time of the server, which a test can move. As in production, and with nothing kept yet."""
    now = [1000.0]
    monkeypatch.setattr(kept, "detect_env", lambda: "production")
    monkeypatch.setattr(kept, "_kept", {})
    monkeypatch.setattr(kept.time, "monotonic", lambda: now[0])
    return now


def test_an_answer_is_kept_until_it_is_too_old(client, clock, db, org_factory):
    def ask():
        answer = client.get("/api/clubs")
        return len(answer.get_json()), answer.headers["Cache-Control"]

    org_factory(name="Chess", type="CLUB")
    db.commit()
    assert ask() == (1, "public, max-age=300")

    org_factory(name="Go", type="CLUB")
    db.commit()
    clock[0] += 299
    assert ask() == (1, "public, max-age=1")
    clock[0] += 1
    assert ask() == (2, "public, max-age=300")


def test_an_answer_is_made_again_before_a_visitor_would_wait_for_it(
    client, app, clock, db, org_factory
):
    client.get("/api/clubs")
    org_factory(name="Chess", type="CLUB")
    db.commit()
    clock[0] += 300 - RENEWED_EVERY
    warm_up(app)
    assert len(client.get("/api/clubs").get_json()) == 1


def test_what_someone_signed_in_sees_is_not_kept(client, clock, bearer):
    signed_in = {path: client.get(path, headers=bearer(**ALICE)) for path in PATHS}

    assert "course" not in kept._kept
    for path, answer in signed_in.items():
        assert client.get(path).get_json() == answer.get_json()


def test_a_failure_is_not_kept(client, clock, monkeypatch):
    with monkeypatch.context() as broken:
        broken.setattr("app.api.campus.managed_org_ids", None)
        assert client.get("/api/clubs").status_code == 500
    assert client.get("/api/clubs").status_code == 200


def test_a_new_worker_asks_for_what_the_pages_show_first(client):
    answers = {path: client.get(path).status_code for path in PATHS}
    # There is no course here.
    assert answers == {path: 404 if "122" in path else 200 for path in PATHS}

    asked = []
    app = Flask(__name__)
    app.before_request(lambda: asked.append(kept.request.path) or "")
    warm_up(app)
    assert sorted(asked) == sorted(PATHS)
