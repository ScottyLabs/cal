from datetime import datetime, timedelta, timezone

import pytest

from tests.api.conftest import ALICE, BOB

URL = "/api/events/user_saved_events"


@pytest.fixture
def save(client, bearer):
    return lambda who, **body: client.post(URL, json=body, headers=bearer(**who))


@pytest.fixture
def saved(client, bearer):
    return lambda who: client.get(URL, headers=bearer(**who)).get_json()


def test_two_users_can_save_the_same_event(save, saved, world):
    # Older web clients still send google_event_id.
    for who in (ALICE, BOB):
        resp = save(who, event_id=world["ev1"], google_event_id=world["ev1"])
        assert resp.status_code == 200
        assert saved(who) == [world["ev1"]]


def test_saving_twice_is_a_no_op(save, saved, world):
    assert save(ALICE, event_id=world["ev1"]).status_code == 200
    assert save(ALICE, event_id=world["ev1"]).status_code == 200
    assert saved(ALICE) == [world["ev1"]]


def test_an_unknown_event_is_404(save, saved):
    assert save(ALICE, event_id=999999).status_code == 404
    assert saved(ALICE) == []


def test_a_missing_event_id_is_400(save, world):
    assert save(ALICE).status_code == 400


def test_unsaving_leaves_other_users_alone(client, bearer, save, saved, world):
    save(ALICE, event_id=world["ev1"])
    save(BOB, event_id=world["ev1"])
    resp = client.delete(f"{URL}/{world['ev1']}", headers=bearer(**ALICE))
    assert resp.status_code == 200
    assert saved(ALICE) == []
    assert saved(BOB) == [world["ev1"]]


def test_saved_occurrences_are_every_date_of_my_events(
    client, bearer, save, world, occurrence_factory, db
):
    start = datetime(2027, 1, 19, 17, tzinfo=timezone.utc)
    dates = [start, start + timedelta(weeks=1)]
    ids = [occurrence_factory(world["ev1"], date).id for date in dates]
    occurrence_factory(world["ev2"], start)
    db.commit()

    added = save(ALICE, event_id=world["ev1"]).get_json()["occurrences"]
    save(BOB, event_id=world["ev2"])
    mine = client.get(
        "/api/events/user_saved_event_occurrences", headers=bearer(**ALICE)
    ).get_json()

    assert added == mine
    assert [o["id"] for o in mine] == ids
    assert {(o["event_id"], o["org"]) for o in mine} == {(world["ev1"], "Org One")}
