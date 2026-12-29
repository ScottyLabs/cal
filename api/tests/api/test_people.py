"""Adding teammates by email, including ones who have never signed in."""

import pytest

from app.models.models import Admin, User
from tests.api.conftest import BOB, CAROL


@pytest.fixture
def add(client, world, bearer):
    def add(*emails):
        path = f"/api/organizations/{world['org1']}/people"
        return client.post(path, json={"emails": emails}, headers=bearer(**BOB))

    return add


def test_teammate_who_never_signed_in_gets_their_role_on_first_login(
    client, world, bearer, add
):
    resp = add("NewPerson@andrew.cmu.edu")
    assert (resp.status_code, resp.get_json()) == (201, {"already": []})

    newcomer = bearer(sub="kc-new", email="newperson@andrew.cmu.edu")
    [org] = client.get("/api/me/organizations", headers=newcomer).get_json()
    assert org["id"] == world["org1"]


def test_who_is_added_has_the_whole_org(client, world, bearer, add):
    add("new@andrew.cmu.edu")
    path = f"/api/organizations/{world['org1']}/people"
    people = client.get(path, headers=bearer(**BOB)).get_json()
    [new] = [person for person in people if person["andrew_id"] == "new"]
    assert (new["role"], new["category_id"]) == ("admin", None)
    assert people[0]["has_account"] and not new["has_account"]


def test_anyone_can_leave_but_not_send_others_away(client, world, bearer, db):
    people = f"/api/organizations/{world['org1']}/people"
    for who, status in (("bob", 403), ("carol", 204)):
        resp = client.delete(f"{people}/{world[who]}", headers=bearer(**CAROL))
        assert resp.status_code == status
    assert db.get(Admin, (world["bob"], world["org1"]))


def test_a_mixed_list_says_who_had_access(add, db):
    resp = add(
        "new@andrew.cmu.edu",
        " alice@andrew.cmu.edu",
        "bob@andrew.cmu.edu",
        "NEW@andrew.cmu.edu",
    )
    assert resp.get_json() == {"already": ["bob@andrew.cmu.edu"]}
    assert db.query(User).filter_by(email="new@andrew.cmu.edu").count() == 1


def test_adding_someone_again_does_not_change_their_access(world, db, add):
    add("carol@andrew.cmu.edu")
    carol = db.get(Admin, (world["carol"], world["org1"]))
    assert carol.category_id == world["cat1"]


@pytest.mark.parametrize(
    "emails, error",
    [
        (["ok@andrew.cmu.edu", "x@gmail.com"], "Not a CMU email: x@gmail.com"),
        (["a@andrew.cmu.edu@andrew.cmu.edu"], "Not a CMU email: a@andrew.cmu.edu@"),
        ([" "], "No emails provided"),
    ],
)
def test_nobody_is_added_when_one_address_is_wrong(add, db, emails, error):
    before = db.query(User).count()
    resp = add(*emails)
    assert resp.status_code == 400
    assert resp.get_json()["error"].startswith(error)
    assert db.query(User).count() == before
