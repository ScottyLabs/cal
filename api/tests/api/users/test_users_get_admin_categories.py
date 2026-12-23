import pytest

from app.models.models import Admin
from tests.api.conftest import ALICE, BOB, CAROL


def categories(client, headers):
    resp = client.get("/api/users/get_admin_categories", headers=headers)
    assert resp.status_code == 200
    return {c["id"] for c in resp.get_json()}


@pytest.mark.parametrize("role", ["admin", "manager"])
def test_org_wide_role_gets_every_category_of_its_org_only(
    client, world, db, bearer, role
):
    db.query(Admin).filter_by(user_id=world["bob"]).update({"role": role})
    db.commit()
    assert categories(client, bearer(**BOB)) == {world["cat1"], world["cat1b"]}


@pytest.mark.parametrize("role", ["admin", "manager"])
def test_role_scoped_to_a_category_gets_only_that_one(client, world, db, bearer, role):
    db.query(Admin).filter_by(user_id=world["carol"]).update({"role": role})
    db.commit()
    assert categories(client, bearer(**CAROL)) == {world["cat1"]}


def test_user_without_a_role_gets_none(client, world, bearer):
    assert categories(client, bearer(**ALICE)) == set()


def test_admin_of_another_org_gets_only_their_own(client, world, db, bearer):
    db.add(Admin(user_id=world["alice"], org_id=world["org2"], role="admin"))
    db.commit()
    assert categories(client, bearer(**ALICE)) == {world["cat2"]}
