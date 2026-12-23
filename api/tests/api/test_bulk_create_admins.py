"""Adding teammates by email, including ones who have never signed in."""

from app.models.admin import create_admin
from app.models.models import Admin, Category, Organization, User
from tests.api.conftest import BOB, SITE_ADMIN

URL = "/api/organizations/bulk_create_admins"


def _add(client, headers, emails, org="Org One"):
    body = {"user_emails": emails, "organization_name": org}
    return client.post(URL, json=body, headers=headers)


def _fail_for(mocker, email):
    """Make saving the admin row fail in the database for one email."""

    def create(session, *, user_id, **kwargs):
        if session.get(User, user_id).email == email:
            user_id = None  # violates NOT NULL on flush, like a real bad row
        return create_admin(session, user_id=user_id, **kwargs)

    mocker.patch("app.api.organizations.create_admin", side_effect=create)


def test_teammate_who_never_signed_in_gets_their_role_on_first_login(
    client, world, bearer
):
    resp = _add(client, bearer(**BOB), "NewPerson@andrew.cmu.edu")

    assert resp.status_code == 201
    body = resp.get_json()
    assert body["created_users"] == ["newperson@andrew.cmu.edu"]
    assert [a["user_email"] for a in body["created_admins"]] == body["created_users"]
    assert body["errors"] == []

    newcomer = bearer(sub="kc-new", email="newperson@andrew.cmu.edu")
    role = client.get("/api/users/get_role", headers=newcomer).get_json()
    assert role["roles"] == [{"role": "admin", "org_id": world["org1"]}]


def test_new_org_is_created_with_its_category_and_admin(client, world, bearer, db):
    resp = _add(client, bearer(**SITE_ADMIN), "lead@andrew.cmu.edu", "Brand New")

    assert resp.status_code == 201
    org = db.query(Organization).filter_by(name="Brand New").one()
    category = db.query(Category).filter_by(org_id=org.id).one()
    admin = db.query(Admin).filter_by(org_id=org.id).one()
    assert admin.category_id == category.id


def test_every_email_in_a_mixed_list_is_reported_once(client, world, bearer, db):
    resp = _add(
        client,
        bearer(**BOB),
        "new@andrew.cmu.edu, alice@andrew.cmu.edu, bob@andrew.cmu.edu, NEW@andrew.cmu.edu",
    )

    assert resp.status_code == 201
    body = resp.get_json()
    assert body["created_users"] == ["new@andrew.cmu.edu"]
    assert [a["user_email"] for a in body["created_admins"]] == [
        "new@andrew.cmu.edu",
        "alice@andrew.cmu.edu",
    ]
    assert body["existing_admins"] == ["bob@andrew.cmu.edu", "new@andrew.cmu.edu"]


def test_adding_an_org_wide_admin_again_does_not_narrow_their_access(
    client, world, bearer, db
):
    _add(client, bearer(**BOB), "bob@andrew.cmu.edu")

    bob = db.query(Admin).filter_by(user_id=world["bob"], org_id=world["org1"]).one()
    assert bob.category_id is None


def test_one_failing_email_does_not_block_the_others(client, world, bearer, db, mocker):
    _fail_for(mocker, "bad@andrew.cmu.edu")

    resp = _add(
        client,
        bearer(**BOB),
        "first@andrew.cmu.edu,bad@andrew.cmu.edu,last@andrew.cmu.edu",
    )

    assert resp.status_code == 201
    body = resp.get_json()
    assert body["errors"] == ["Could not add bad@andrew.cmu.edu"]
    assert body["created_users"] == ["first@andrew.cmu.edu", "last@andrew.cmu.edu"]
    assert db.query(User).filter_by(email="bad@andrew.cmu.edu").count() == 0
    for admin in body["created_admins"]:
        assert db.query(Admin).filter_by(user_id=admin["user_id"]).count() == 1


def test_nothing_is_saved_when_every_email_fails(client, world, bearer, db, mocker):
    _fail_for(mocker, "lead@andrew.cmu.edu")

    resp = _add(client, bearer(**SITE_ADMIN), "lead@andrew.cmu.edu", "Brand New")

    assert resp.status_code == 500
    assert resp.get_json()["errors"] == ["Could not add lead@andrew.cmu.edu"]
    assert db.query(Organization).filter_by(name="Brand New").count() == 0
    assert db.query(User).filter_by(email="lead@andrew.cmu.edu").count() == 0


def test_an_address_that_could_never_sign_in_is_rejected(client, world, bearer, db):
    resp = _add(
        client,
        bearer(**BOB),
        "ok@andrew.cmu.edu,jdoe@andrew.cmu.edu@andrew.cmu.edu,x@gmail.com",
    )

    assert resp.status_code == 400
    assert resp.get_json()["error"] == (
        "Not a CMU email: jdoe@andrew.cmu.edu@andrew.cmu.edu, x@gmail.com"
    )
    assert db.query(User).filter_by(email="ok@andrew.cmu.edu").count() == 0
