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
        f"/api/users/schedules/{schedule}",
        json={"name": name},
        headers=bearer(**caller),
    )

    assert resp.status_code == status
    db.expire_all()
    assert db.get(Schedule, schedule).name == kept
