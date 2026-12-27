"""Who someone is comes only from their token, never from an id in the address or the body."""

import pytest

from app.models.models import Schedule, UserSavedEvent
from tests.api.conftest import ALICE, BOB


@pytest.mark.parametrize("header", ["Basic Ym9iOmh1bnRlcjI=", "Bearer   "])
def test_malformed_authorization_header(client, world, header):
    resp = client.get("/api/me", headers={"Authorization": header})
    assert resp.status_code == 401


def test_invalid_token_is_rejected_even_on_public_routes(client, world):
    resp = client.get("/api/events/campus", headers={"Authorization": "Bearer nope"})
    assert resp.status_code == 401


def test_me_returns_the_token_owner(client, world, bearer):
    resp = client.get("/api/me", headers=bearer(**BOB))
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["id"] == world["bob"]
    assert body["email"] == "bob@andrew.cmu.edu"
    assert "clerk_id" not in body


def test_someone_elses_id_is_ignored_when_reading(client, world, bearer, db):
    db.add(Schedule(user_id=world["bob"], semester="Spring_27"))
    db.commit()
    path = f"/api/schedule?user_id={world['bob']}"
    alices, bobs = (
        client.get(path, headers=bearer(**who)).get_json()["schedule_id"]
        for who in (ALICE, BOB)
    )
    assert alices != bobs


def test_someone_elses_id_is_ignored_when_going(client, world, bearer, db):
    db.add_all(
        Schedule(user_id=world[who], semester="Spring_27") for who in ("alice", "bob")
    )
    db.commit()
    resp = client.put(
        "/api/calendar/going",
        json={
            "user_id": world["bob"],
            "changes": [{"event_id": world["ev1"], "going": True}],
        },
        headers=bearer(**ALICE),
    )
    assert resp.status_code == 204
    rows = db.query(UserSavedEvent).all()
    assert [(r.user_id, r.event_id) for r in rows] == [(world["alice"], world["ev1"])]


def test_cannot_touch_someone_elses_schedule(client, world, bearer, db):
    bobs = Schedule(user_id=world["bob"], semester="Spring_27")
    db.add(bobs)
    db.commit()
    sid = bobs.id

    for method, path in [
        ("POST", f"/api/schedules/{sid}/feed"),
        ("PUT", f"/api/schedules/{sid}/organizations/{world['org1']}"),
        ("DELETE", f"/api/schedules/{sid}/organizations/{world['org1']}"),
    ]:
        resp = client.open(path, method=method, headers=bearer(**ALICE))
        assert resp.status_code == 404, path
    db.expire_all()
    assert db.get(Schedule, sid) is not None

    resp = client.get(f"/api/schedule?schedule_id={sid}", headers=bearer(**ALICE))
    assert resp.status_code == 200
    assert resp.get_json().get("schedule_id") != sid
