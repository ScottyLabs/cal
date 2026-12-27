"""First Keycloak login links an existing users row by email, or creates one."""

import pytest
from sqlalchemy import event

from app.models.models import Admin, User
from tests.api.conftest import SITE_ADMIN


def _me(client, bearer, **claims):
    return client.get("/api/me", headers=bearer(**claims))


def test_links_existing_clerk_user_by_email(client, db, bearer, user_factory):
    old = user_factory(email="Dana@andrew.cmu.edu", clerk_id="user_2clerk", fname=None)
    db.commit()

    resp = _me(
        client, bearer, sub="kc-dana", email="dana@andrew.cmu.edu", given_name="Dana"
    )
    assert resp.status_code == 200
    assert resp.get_json()["id"] == old.id

    db.expire_all()
    row = db.get(User, old.id)
    assert row.oidc_sub == "kc-dana"
    assert row.clerk_id == "user_2clerk"  # legacy data is kept
    assert row.fname == "Dana"
    assert db.query(User).count() == 1

    # Later logins find the row by sub alone, even if the email changed.
    again = _me(client, bearer, sub="kc-dana", email="renamed@andrew.cmu.edu")
    assert again.get_json()["id"] == old.id


def test_links_bulk_created_admin_placeholder(
    client, db, bearer, user_factory, org_factory
):
    org = org_factory(name="Club")
    placeholder = user_factory(email="erin@andrew.cmu.edu")
    db.add(Admin(user_id=placeholder.id, org_id=org.id, role="admin"))
    db.commit()

    resp = client.get(
        "/api/me/organizations",
        headers=bearer(sub="kc-erin", email="erin@andrew.cmu.edu"),
    )
    assert resp.status_code == 200
    assert [found["id"] for found in resp.get_json()] == [org.id]


def test_creates_a_new_user(client, db, bearer):
    resp = _me(
        client, bearer, sub="kc-new", email="newbie@andrew.cmu.edu", given_name="New"
    )
    assert resp.status_code == 200
    user = db.query(User).one()
    assert (user.oidc_sub, user.email, user.fname) == (
        "kc-new",
        "newbie@andrew.cmu.edu",
        "New",
    )


def test_never_steals_a_row_linked_to_another_account(client, db, bearer, user_factory):
    user_factory(email="gina@andrew.cmu.edu", oidc_sub="kc-gina")
    db.commit()
    resp = _me(client, bearer, sub="kc-impostor", email="gina@andrew.cmu.edu")
    assert resp.status_code == 409
    db.expire_all()
    assert db.query(User).filter_by(oidc_sub="kc-impostor").count() == 0


@pytest.mark.parametrize("username", ["jdoe", "jdoe@andrew.cmu.edu"])
def test_links_a_real_realm_token_with_an_unverified_cmu_email(
    client, db, bearer, user_factory, username
):
    # The shape of an actual scottylabs-realm access token: CMU logins carry the LDAP address (often a first.last@cmu.edu alias), email_verified is false, and preferred_username is the bare Andrew ID. Every account is created by the CMU login (other providers are link-only) and users cannot edit username or email, so this must link the Clerk-era row.
    row = user_factory(email="jdoe@andrew.cmu.edu", clerk_id="user_2clerk")
    db.commit()
    resp = _me(
        client,
        bearer,
        sub="kc-jdoe",
        email="jane.doe@cmu.edu",
        email_verified=False,
        preferred_username=username,
    )
    assert resp.status_code == 200
    assert resp.get_json()["id"] == row.id
    db.expire_all()
    assert db.get(User, row.id).oidc_sub == "kc-jdoe"
    assert db.query(User).count() == 1


def test_non_cmu_email_is_never_used_to_link(client, db, bearer, user_factory):
    row = user_factory(email="hank@gmail.com")
    db.commit()
    for verified in (True, False):
        resp = _me(
            client,
            bearer,
            sub="kc-hank",
            email="hank@gmail.com",
            email_verified=verified,
            preferred_username="hank",
        )
        assert resp.status_code == 200
        assert resp.get_json()["id"] != row.id
    db.expire_all()
    assert db.get(User, row.id).oidc_sub is None


def test_creates_a_user_from_the_andrew_id_alone(client, db, bearer):
    resp = _me(client, bearer, sub="kc-yara", email=None, preferred_username="yara")
    assert resp.status_code == 200
    assert db.query(User).one().email == "yara@andrew.cmu.edu"


def test_no_cmu_identity_fails_private_routes_but_not_public_ones(client, db, bearer):
    claims = dict(
        sub="kc-nobody",
        email="nobody@gmail.com",
        preferred_username="not an andrew id",
    )
    assert _me(client, bearer, **claims).status_code == 403
    # A public route must still work rather than blanking the whole app.
    assert client.get("/api/events/campus", headers=bearer(**claims)).status_code == 200
    assert db.query(User).count() == 0


def test_placeholder_linked_by_a_parallel_first_request(
    client, db, bearer, user_factory
):
    """The first page load sends several requests at once; all must succeed."""
    placeholder = user_factory(email="erin@andrew.cmu.edu")
    db.commit()

    looked = []

    @event.listens_for(db.get_bind(), "after_cursor_execute")
    def other_request_links_first(conn, cursor, statement, *_):
        if "FROM users" in statement and not looked:
            looked.append(statement)
            conn.connection.cursor().execute("UPDATE users SET oidc_sub = 'kc-erin'")

    resp = _me(client, bearer, sub="kc-erin", email="erin@andrew.cmu.edu")

    assert resp.status_code == 200
    assert resp.get_json()["id"] == placeholder.id


ALIAS = {
    "sub": "sub-andy",
    "email": "andrew.carnegie@cmu.edu",
    "preferred_username": "acarnegi",
}


def _add(client, bearer, org_id):
    return client.post(
        f"/api/organizations/{org_id}/people",
        json={"emails": ["acarnegi@andrew.cmu.edu"], "role": "admin"},
        headers=bearer(**SITE_ADMIN),
    )


def _runs(client, bearer):
    orgs = client.get("/api/me/organizations", headers=bearer(**ALIAS)).get_json()
    return [org["id"] for org in orgs]


def test_someone_with_an_alias_is_added_by_their_andrew_id(client, bearer, org_factory):
    org = org_factory(name="KGB")
    # They signed in before.
    assert _runs(client, bearer) == []
    assert _add(client, bearer, org.id).status_code == 201
    assert _runs(client, bearer) == [org.id]
    people = client.get(
        f"/api/organizations/{org.id}/people", headers=bearer(**ALIAS)
    ).get_json()
    assert [person["andrew_id"] for person in people] == ["acarnegi"]


def test_access_that_went_to_a_second_account_is_theirs(
    db, client, bearer, org_factory, user_factory, admin_factory
):
    # As it was before Andrew IDs were kept.
    user_factory(email="andrew.carnegie@cmu.edu", oidc_sub="sub-andy")
    other = user_factory(email="acarnegi@andrew.cmu.edu")
    org = org_factory(name="KGB")
    admin_factory(user=other, org=org)
    db.commit()
    assert _runs(client, bearer) == [org.id]
    assert _runs(client, bearer) == [org.id]
