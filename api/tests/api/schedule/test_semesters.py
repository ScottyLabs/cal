"""One schedule for each semester, which makes itself."""

import datetime

import pytest

from app.models import schedule as schedules
from app.models.models import Schedule, ScheduleOrg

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
    assert (first["courses"], first["clubs"]) == ([], [])
    # A second tab gets the same one.
    again = open_app()
    assert again["schedule_id"] == first["schedule_id"]
    listed = client.get("/api/schedules", headers=bearer(**ALICE)).get_json()
    assert listed == [{"id": first["schedule_id"], "name": "Spring 2027"}]


def test_clubs_go_on_and_old_courses_do_not(
    db, open_app, semester, org_factory, add_course
):
    semester("Fall_26")
    fall = open_app()["schedule_id"]
    club, old = org_factory(type="CLUB"), add_course("A")
    late = add_course("C", name="21-241 Matrices")
    new = add_course("A", "B", name="15-213 Systems")
    for org, sections, made in (
        (club, None, "2026-01-10"),
        (old, {"Fall_26": ["A"]}, "2026-01-10"),
        (new, {"Spring_27": ["B"]}, "2026-01-10"),
        # Followed since registration, but for fall.
        (late, {"Fall_26": ["C"]}, None),
    ):
        link = ScheduleOrg(schedule_id=fall, org_id=org.id, sections=sections)
        if made:
            link.created_at = f"{made}T00:00:00+00:00"
        db.add(link)
    db.get(Schedule, fall).feed_token = "secret"
    db.commit()

    semester("Spring_27")
    spring = open_app()
    assert [c["org_id"] for c in spring["clubs"]] == [club.id]
    # Chosen in the registration for spring, which was before fall ended.
    assert [c["org_id"] for c in spring["courses"]] == [new.id]
    db.expire_all()
    # Other calendars go on by themselves.
    now = db.get(Schedule, spring["schedule_id"])
    assert (now.feed_token, db.get(Schedule, fall).feed_token) == ("secret", None)
    # The one before is still there to look at.
    assert len(open_app(fall)["courses"]) == 3


def test_setup_asks_until_it_is_finished_or_in_a_new_semester_until_there_are_classes(
    open_app, semester, client, bearer, add_course
):
    semester("Spring_27")
    course = add_course("A", "B")
    first = open_app()
    base = f"/api/schedules/{first['schedule_id']}"
    path = f"{base}/organizations/{course.id}"

    def choose(section):
        body = {"semester": "Spring_27", "section": section}
        client.put(f"{path}/section", headers=bearer(**ALICE), json=body)

    # On any device, also with classes.
    choose("A")
    assert (first["setup"], open_app()["setup"]) == ("first", "first")
    assert client.delete(f"{base}/setup", headers=bearer(**ALICE)).status_code == 204
    assert open_app()["setup"] is None
    semester("Fall_27")
    assert open_app()["setup"] == "term"
    base = f"/api/schedules/{open_app()['schedule_id']}"
    path = f"{base}/organizations/{course.id}"
    choose(None)
    assert open_app()["setup"] == "term"
    choose("A")
    assert open_app()["setup"] is None


@pytest.mark.parametrize(
    ("today", "semester"),
    [
        ("2026-12-10", "Fall_26"),  # finals
        ("2026-12-20", "Spring_27"),
        ("2027-02-01", "Spring_27"),
        ("2027-05-05", "Spring_27"),  # finals
    ],
)
def test_a_semester_lasts_until_its_finals_are_over(monkeypatch, today, semester):
    class Now(datetime.datetime):
        @classmethod
        def now(cls, tz=None):
            return cls.fromisoformat(today).replace(tzinfo=tz)

    monkeypatch.setattr(schedules, "datetime", Now)
    assert schedules.this_semester() == semester
