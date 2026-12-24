from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import Session

from app.models.models import Course
from app.models.schedule_sections import SOC_SOURCE_URL

SOON = datetime.now(timezone.utc) + timedelta(days=30)
ENDED = datetime.now(timezone.utc) - timedelta(days=30)


@pytest.fixture
def add_course(
    db,
    monkeypatch,
    org_factory,
    event_factory,
    recurrence_rule_factory,
):
    monkeypatch.setattr("app.get_session", lambda: Session(bind=db.connection()))
    org = org_factory(name="15-122 Principles", type="COURSE")
    db.add(Course(course_number="15122", course_name="Principles", org_id=org.id))

    def section(title, until, by_day, semester="Spring_27", **event):
        start = datetime(2026, 1, 13, 5, 30, tzinfo=timezone.utc)
        event = event_factory(
            org=org,
            title=title,
            semester=semester,
            start_datetime=start,
            source_url=None if title == "Office hours" else SOC_SOURCE_URL,
            **event,
        )
        recurrence_rule_factory(event_id=event.id, until=until, by_day=by_day)

    return section


def test_course_lists_the_sections_that_have_not_ended(client, add_course):
    add_course("15122 B", SOON, ["FR"])
    add_course("15122 A", SOON, [])
    add_course("15122 Lec 3", SOON, ["TU", "SU"], event_timezone="Asia/Qatar")
    add_course("15122 Lec 1", ENDED, ["TU"], semester="Fall_26")
    add_course("Office hours", SOON, ["MO"])

    for number in ("15-122", "15122"):
        course = client.get(f"/api/organizations/courses/{number}").get_json()
        assert (course["number"], course["name"]) == ("15-122", "Principles")
        assert (course["managed"], course["source"]) == (
            False,
            "the Schedule of Classes",
        )
        [term] = course["terms"]
        assert term["semester"] == "Spring_27"
        sections = term["sections"]
        assert [(s["name"], s["meetings"][0]["days"]) for s in sections] == [
            ("Lec 3", ["SU", "TU"]),
            ("A", []),
            ("B", ["FR"]),
        ]
        assert sections[0]["event_timezone"] == "Asia/Qatar"


def test_course_without_current_sections_says_when_it_ran(client, add_course):
    add_course("15122 A", ENDED, ["FR"], semester="Fall_26")

    course = client.get("/api/organizations/courses/15122").get_json()

    assert course["terms"] == []
    assert course["last_offered"] == "Fall_26"


def test_course_without_any_section_does_not_name_a_source(client, add_course):
    add_course("Office hours", SOON, ["MO"])

    course = client.get("/api/organizations/courses/15122").get_json()

    assert course["source"] is None


def test_unknown_course(client, add_course):
    assert client.get("/api/organizations/courses/99-999").status_code == 404
