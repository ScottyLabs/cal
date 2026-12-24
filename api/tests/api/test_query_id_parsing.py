"""Ids in the query string must be integers; a missing one keeps its own meaning."""

import pytest

from tests.api.conftest import ALICE, SITE_ADMIN


@pytest.mark.parametrize(
    ("path", "who", "name"),
    [
        ("/api/organizations/get_admins_in_org", SITE_ADMIN, "org_id"),
        ("/api/schedule/", ALICE, "schedule_id"),
        ("/api/schedule/export", ALICE, "schedule_id"),
    ],
)
def test_non_numeric_id_is_400(client, world, bearer, path, who, name):
    resp = client.get(f"{path}?{name}=abc", headers=bearer(**who))

    assert resp.status_code == 400
    assert resp.get_json() == {"error": f"{name} must be an integer"}


def test_missing_id_is_unchanged(client, world, bearer):
    assert client.get("/api/schedule/", headers=bearer(**ALICE)).status_code == 200
