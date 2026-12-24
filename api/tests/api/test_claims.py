"""Asking to run a club or course, or to add a club. Against Postgres, for the indexes that allow one open claim."""

import pytest
from sqlalchemy.orm import sessionmaker

from app.models.models import Admin, Category, Claim, Organization, User
from tests.api.conftest import ALICE, BOB, CAROL, SITE_ADMIN


@pytest.fixture
def session_factory(engine):
    connection = engine.connect()
    transaction = connection.begin()
    yield sessionmaker(
        bind=connection,
        autoflush=False,
        join_transaction_mode="create_savepoint",
    )
    transaction.rollback()
    connection.close()


@pytest.fixture
def ask(client, world, bearer):
    def post(user=ALICE, **body):
        body = {"note": "president", **body}
        return client.post("/api/claims/", json=body, headers=bearer(**user))

    return post


@pytest.fixture
def decide(client, bearer):
    def post(claim, user, approve=True):
        return client.post(
            f"/api/claims/{claim.get_json()['id']}",
            json={"approve": approve},
            headers=bearer(**user),
        )

    return post


@pytest.fixture
def pending(client, bearer):
    def get(user):
        return client.get("/api/claims/", headers=bearer(**user)).get_json()

    return get


@pytest.fixture
def summary(client, bearer):
    def get(org_id, user=None):
        headers = bearer(**user) if user else {}
        page = client.get(f"/api/organizations/{org_id}/summary", headers=headers)
        return page.get_json()

    return get


def _access(db, user_id, org_id):
    db.expire_all()
    admin = db.get(Admin, (user_id, org_id))
    return admin and (admin.role, admin.category_id)


def test_an_approved_claim_gives_the_whole_host(ask, decide, summary, world, db):
    claim = ask(org_id=world["org2"])
    assert claim.status_code == 201
    before = summary(world["org2"], ALICE)
    assert (before["managed"], before["yours"], before["claimed"]) == (
        False,
        False,
        True,
    )

    assert decide(claim, SITE_ADMIN).status_code == 204

    assert _access(db, world["alice"], world["org2"]) == ("manager", None)
    after = summary(world["org2"], ALICE)
    assert (after["managed"], after["yours"], after["claimed"]) == (True, True, False)
    decided = db.query(Claim).one()
    root = db.query(User).filter_by(oidc_sub=SITE_ADMIN["sub"]).one()
    assert (decided.status, decided.decided_by) == ("approved", root.id)
    assert decided.decided_at


def test_a_declined_claim_gives_nothing_and_can_be_made_again(
    ask, decide, pending, world, db
):
    assert decide(ask(org_id=world["org2"]), SITE_ADMIN, False).status_code == 204
    assert _access(db, world["alice"], world["org2"]) is None
    assert pending(SITE_ADMIN) == []
    assert ask(org_id=world["org2"]).status_code == 201


@pytest.mark.parametrize("user", [ALICE, CAROL], ids=["stranger", "one category"])
def test_only_someone_who_runs_the_whole_host_decides(
    ask, decide, pending, world, db, user
):
    claim = ask(org_id=world["org1"])
    assert pending(user) == []
    assert decide(claim, user).status_code == 403
    assert _access(db, world["alice"], world["org1"]) is None

    assert [c["id"] for c in pending(BOB)] == [claim.get_json()["id"]]
    assert decide(claim, BOB).status_code == 204


def test_a_host_admin_does_not_see_or_decide_other_claims(ask, decide, pending, world):
    other = ask(org_id=world["org2"])
    new = ask(name="Robotics Club", kind="club")
    assert pending(BOB) == []
    assert decide(other, BOB).status_code == 403
    assert decide(new, BOB).status_code == 403


def test_a_claim_is_decided_once(ask, decide, world, db):
    claim = ask(org_id=world["org2"])
    assert decide(claim, SITE_ADMIN, approve=False).status_code == 204
    assert decide(claim, SITE_ADMIN).status_code == 409
    assert _access(db, world["alice"], world["org2"]) is None


def test_someone_with_one_category_can_claim_the_rest(ask, decide, world, db):
    assert decide(ask(CAROL, org_id=world["org1"]), BOB).status_code == 204
    assert _access(db, world["carol"], world["org1"]) == ("admin", None)


def test_requests_say_who_asks_and_for_what(ask, pending, world, db):
    alice = db.get(User, world["alice"])
    alice.fname, alice.lname = "Alice", "Lee"
    db.commit()
    ask(org_id=world["org2"])
    ask(name=" Robotics  Club ", kind="club", note="treasurer")

    claim, new = pending(SITE_ADMIN)

    assert claim | {"id": 0} == {
        "id": 0,
        "org_id": world["org2"],
        "host": "Org Two",
        "name": "Alice Lee",
        "email": "alice@andrew.cmu.edu",
        "note": "president",
    }
    assert (new["org_id"], new["host"], new["note"]) == (
        None,
        "Robotics Club",
        "treasurer",
    )


def test_a_new_club_exists_only_once_approved(ask, decide, world, db):
    claim = ask(name="Robotics Club", kind="club")
    clubs = db.query(Organization).filter_by(name="Robotics Club")
    assert clubs.count() == 0

    assert decide(claim, SITE_ADMIN).status_code == 204

    club = clubs.one()
    assert club.type == "CLUB"
    assert _access(db, world["alice"], club.id) == ("manager", None)
    # Without a category there is nowhere to add an event.
    assert db.query(Category).filter_by(org_id=club.id).count() == 1


def test_a_claimed_club_without_categories_gets_one(ask, decide, world, db):
    club = Organization(name="Imported", type="CLUB")
    db.add(club)
    db.commit()
    assert decide(ask(org_id=club.id), SITE_ADMIN).status_code == 204
    assert db.query(Category).filter_by(org_id=club.id).count() == 1


def test_a_taken_name_points_to_the_host_that_has_it(ask, decide, world, db):
    taken = ask(name="org-one", kind="club")
    assert taken.status_code == 409
    assert taken.get_json() == {
        "error": "Org One is already on CMU Cal",
        "org": {"id": world["org1"], "name": "Org One", "type": "CLUB"},
    }

    first, second = (
        ask(user, name=name, kind="club")
        for user, name in ((ALICE, "Robotics"), (CAROL, "robotics"))
    )
    assert decide(first, SITE_ADMIN).status_code == 204
    assert decide(second, SITE_ADMIN).get_json()["org"]["name"] == "Robotics"
    assert db.query(Organization).filter_by(name="robotics").count() == 0


def test_one_open_claim_for_each_person_and_host(ask, world):
    assert ask(org_id=world["org2"]).status_code == 201
    assert ask(org_id=world["org2"]).status_code == 409
    assert ask(CAROL, org_id=world["org2"]).status_code == 201

    assert ask(name="Robotics", kind="club").status_code == 201
    assert ask(name="ROBOTICS", kind="club").status_code == 409
    assert ask(name="Rowing", kind="club").status_code == 201


def test_who_runs_it_already_has_nothing_to_claim(ask, world):
    assert ask(BOB, org_id=world["org1"]).status_code == 409


@pytest.mark.parametrize(
    ("body", "status"),
    [
        ({"org_id": 999999999}, 404),
        ({"org_id": "x"}, 400),
        ({"name": "15-999 New Course", "kind": "course"}, 400),
        ({"name": "  ", "kind": "club"}, 400),
        ({"name": "x" * 201, "kind": "club"}, 400),
        ({"name": "Robotics", "kind": "club", "note": " "}, 400),
        ({"name": "Robotics", "kind": "club", "note": "x" * 501}, 400),
    ],
)
def test_what_cannot_be_claimed(ask, db, body, status):
    assert ask(**body).status_code == status
    assert db.query(Claim).count() == 0


def test_claims_need_an_account(client, world):
    assert client.get("/api/claims/").status_code == 401
    assert client.post("/api/claims/", json={}).status_code == 401


def test_a_host_is_managed_once_someone_with_all_of_it_signed_in(
    client, summary, world, db
):
    def managed():
        clubs = client.get("/api/organizations/clubs").get_json()
        listed = {club["id"]: club["managed"] for club in clubs}
        page = summary(world["org1"])
        assert (page["yours"], page["claimed"]) == (False, False)
        assert listed[world["org1"]] == page["managed"]
        return page["managed"]

    assert managed()

    # Carol, who has one category, does not count.
    bob = db.get(User, world["bob"])
    bob.oidc_sub = None
    db.commit()
    assert not managed()


def test_a_page_says_where_it_comes_from_only_when_known(summary, world, db):
    org = db.get(Organization, world["org2"])
    assert summary(org.id)["source"] is None
    org.join_url = "https://tartanconnect.cmu.edu/club_signup?club_id=1"
    db.commit()
    assert summary(org.id)["source"] == "TartanConnect"
