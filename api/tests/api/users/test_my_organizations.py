from app.models.models import Admin
from tests.api.conftest import ALICE, BOB, SITE_ADMIN

URL = "/api/me/organizations"


def test_what_someone_runs_by_name(client, world, db, bearer):
    db.add(Admin(user_id=world["bob"], org_id=world["org2"], role="manager"))
    db.commit()
    orgs = client.get(URL, headers=bearer(**BOB)).get_json()
    assert [org["id"] for org in orgs] == [world["org1"], world["org2"]]
    assert client.get(URL, headers=bearer(**ALICE)).get_json() == []


def test_a_site_admin_is_one_without_running_anything(client, world, bearer):
    assert client.get(URL, headers=bearer(**SITE_ADMIN)).get_json() == []
    assert client.get("/api/me", headers=bearer(**SITE_ADMIN)).get_json()[
        "is_site_admin"
    ]


def test_it_takes_a_token(client, world):
    assert client.get(URL, headers={"Clerk-User-Id": "x"}).status_code == 401
