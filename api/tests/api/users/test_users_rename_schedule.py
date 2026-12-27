import pytest

from app.models.models import Schedule
from tests.api.conftest import ALICE, BOB


@pytest.fixture
def schedule(db, world):
    schedule = Schedule(user_id=world["alice"], name="Fall 26")
    db.add(schedule)
    db.commit()
    return schedule.id


@pytest.mark.parametrize(
    "caller, name, status, kept",
    [
        (ALICE, " Spring 27 ", 200, "Spring 27"),
        (ALICE, "  ", 400, "Fall 26"),
        (ALICE, 5, 400, "Fall 26"),
        (BOB, "Mine now", 404, "Fall 26"),
    ],
)
def test_only_its_owner_renames_a_schedule(
    client, bearer, db, schedule, caller, name, status, kept
):
    resp = client.patch(
        f"/api/schedules/{schedule}",
        json={"name": name},
        headers=bearer(**caller),
    )

    assert resp.status_code == status
    db.expire_all()
    assert db.get(Schedule, schedule).name == kept


def test_a_second_tab_gets_the_first_schedule_too(client, world, bearer):
    def create(**more):
        body = {"name": "Spring 2027", **more}
        return client.post(
            "/api/schedules", json=body, headers=bearer(**ALICE)
        ).get_json()

    first = create(first=True)
    assert create(first=True) == first
    # A schedule that someone asks for is always a new one.
    assert create()["id"] != first["id"]
