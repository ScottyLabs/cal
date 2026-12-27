"""One schedule for each semester, which makes itself."""

import pytest

from app.models import schedule as schedules
from app.models.models import Schedule, ScheduleOrg, User

from ..conftest import ALICE


@pytest.fixture
def semester(monkeypatch):
    def set_to(label):
        monkeypatch.setattr(schedules, "this_semester", lambda: label)

    return set_to


@pytest.fixture
def open_app(client, bearer, alice):
    def get(schedule_id=None):
        query = f"?schedule_id={schedule_id}" if schedule_id else ""
        return client.get(f"/api/schedule{query}", headers=bearer(**ALICE)).get_json()

    return get


def test_a_new_person_gets_one(open_app, semester, client, bearer):
    semester("Spring_27")
    first = open_app()
    assert (first["is_new"], first["courses"], first["clubs"]) == (True, [], [])
    # A second tab gets the same one.
    again = open_app()
    assert (again["is_new"], again["schedule_id"]) == (False, first["schedule_id"])
    listed = client.get("/api/schedules", headers=bearer(**ALICE)).get_json()
    assert listed == [{"id": first["schedule_id"], "name": "Spring 2027"}]


def test_clubs_go_on_and_old_courses_do_not(
    db, open_app, semester, alice, org_factory, add_course
):
    semester("Fall_26")
    fall = open_app()["schedule_id"]
    club, old, new = org_factory(type="CLUB"), add_course("A"), None
    new = add_course("A", "B", name="15-213 Systems")
    for org, sections, made in (
        (club, None, "2026-01-10"),
        (old, {"Fall_26": ["A"]}, "2026-01-10"),
        (new, {"Spring_27": ["B"]}, None),
    ):
        link = ScheduleOrg(schedule_id=fall, org_id=org.id, sections=sections)
        if made:
            link.created_at = f"{made}T00:00:00+00:00"
        db.add(link)
    db.get(Schedule, fall).feed_token = "secret"
    db.get(User, alice.id).google_schedule_id = fall
    db.commit()

    semester("Spring_27")
    spring = open_app()
    assert spring["is_new"]
    assert [c["org_id"] for c in spring["clubs"]] == [club.id]
    # Chosen in the registration for spring, which was before fall ended.
    assert [c["org_id"] for c in spring["courses"]] == [new.id]
    db.expire_all()
    # Other calendars go on by themselves.
    now = db.get(Schedule, spring["schedule_id"])
    assert (now.feed_token, db.get(Schedule, fall).feed_token) == ("secret", None)
    assert db.get(User, alice.id).google_schedule_id == now.id
    # The one before is still there to look at.
    assert len(open_app(fall)["courses"]) == 2
