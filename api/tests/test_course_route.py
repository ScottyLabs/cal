from datetime import datetime, time, timedelta, timezone

import pytest
from sqlalchemy.orm import Session

from app.models.models import Course
from app.models.schedule_sections import SOC_SOURCE_URL
from app.utils.date import DEFAULT_TZ

SOON = datetime.now(timezone.utc) + timedelta(days=30)
ENDED = datetime.now(timezone.utc) - timedelta(days=30)
FIRST_DAY = datetime(2026, 1, 13, 5, 30, tzinfo=timezone.utc)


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
        event = event_factory(
            org=org,
            title=title,
            semester=semester,
            start_datetime=event.pop("start_datetime", FIRST_DAY),
            source_url=None if title == "Office hours" else SOC_SOURCE_URL,
            **event,
        )
        recurrence_rule_factory(event_id=event.id, until=until, by_day=by_day)

    section.org = org
    return section


def test_course_lists_the_sections_that_have_not_ended(client, add_course):
    add_course("15122 B", SOON, ["FR"])
    add_course("15122 A", SOON, [])
    add_course("15122 Lec 3", SOON, ["TU", "SU"], event_timezone="Asia/Qatar")
    add_course("15122 Lec 1", ENDED, ["TU"], semester="Fall_26")
    add_course("Office hours", SOON, ["MO"])

    for number in ("15-122", "15122"):
        course = client.get(f"/api/courses/{number}").get_json()
        assert (course["number"], course["name"]) == ("15-122", "Principles")
        assert (course["managed"], course["source"]) == (
            False,
            "Schedule of Classes",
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

    course = client.get("/api/courses/15122").get_json()

    assert course["terms"] == []
    assert course["last_offered"] == "Fall_26"


def test_course_without_any_section_does_not_name_a_source(client, add_course):
    add_course("Office hours", SOON, ["MO"])

    course = client.get("/api/courses/15122").get_json()

    assert course["source"] is None


def test_unknown_course(client, add_course):
    assert client.get("/api/courses/99-999").status_code == 404


@pytest.fixture
def directory(client):
    def get():
        response = client.get("/api/courses")
        assert response.status_code == 200
        return response.get_json()

    return get


def test_the_directory_has_the_week_of_every_section(directory, add_course):
    add_course("15122 A", SOON, ["WE", "MO"], location="Pittsburgh")
    later = FIRST_DAY + timedelta(hours=8)
    add_course("15122 A", SOON, ["FR"], location="Pittsburgh", start_datetime=later)
    add_course("15122 Lec 1", SOON, ["TU"], location="Pittsburgh")
    add_course("15122 W", SOON, ["SU"], location="Doha", event_timezone="Asia/Qatar")
    add_course("Office hours", SOON, ["MO"])

    at_night = [30, 150]
    assert directory() == {
        "semester": "Spring_27",
        "campuses": ["Pittsburgh", "Doha"],
        "courses": [
            [
                add_course.org.id,
                "15-122",
                "Principles",
                [
                    [0, 1, [["2", *at_night]]],
                    [0, 0, [["13", *at_night], ["5", 510, 630]]],
                    [1, 0, [["0", 510, 630]]],
                ],
            ]
        ],
    }


def test_the_directory_is_of_the_semester_that_is_on_or_comes_next(
    directory, add_course
):
    add_course("15122 A", ENDED, ["MO"], semester="Fall_26")
    # Between two semesters, until the next one is posted.
    assert directory()["semester"] == "Fall_26"

    later = FIRST_DAY + timedelta(weeks=20)
    add_course("15122 A", SOON, ["MO"], semester="Fall_27", start_datetime=later)
    assert directory()["semester"] == "Fall_27"

    add_course("15122 A", SOON, ["MO"], semester="Spring_27")
    assert directory()["semester"] == "Spring_27"


@pytest.fixture
def hold(db, event_factory, occurrence_factory):
    """Two hours from 2 PM on this weekday, in these weeks from now."""
    today = datetime.now(DEFAULT_TZ).date()

    def add(org, title, weekday, weeks, **fields):
        first = today + timedelta(days=(weekday - today.weekday()) % 7)
        starts = [
            datetime.combine(first + timedelta(weeks=week), time(14), DEFAULT_TZ)
            for week in weeks
        ]
        event = event_factory(org=org, title=title, start_datetime=starts[0], **fields)
        for start in starts:
            occurrence_factory(event.id, start, timedelta(hours=2))

    return add


def test_a_course_says_when_there_is_help_in_a_normal_week(
    client, add_course, org_factory, hold
):
    course = add_course.org
    center = org_factory(name="SASC", type="DEPARTMENT")
    monday, sunday = 0, 6
    hold(course, "Office hours", monday, range(-1, 6), location="GHC 4")
    hold(course, "Office hours", sunday, range(-1, 6), location="GHC 4")
    hold(center, "SI 15122", monday, range(1, 9), location="POS 146")
    hold(center, "SI 15-122", sunday, range(1, 9), location="POS 146")

    hold(center, "SI 15150", monday, range(6))
    hold(org_factory(name="Fair", type="GROUP"), "Room 15122", monday, range(6))
    hold(course, "Review session", monday, [1])
    hold(course, "Old office hours", monday, range(-5, -1))
    hold(course, "Lab open", monday, range(6), is_all_day=True)
    hold(course, "15122 A", monday, range(6), source_url=SOC_SOURCE_URL)

    help = client.get("/api/courses/15122").get_json()["help"]

    assert [(h["title"], h["days"], h["location"]) for h in help] == [
        ("Office hours", ["SU", "MO"], "GHC 4"),
        ("SI 15-122", ["SU"], "POS 146"),
        ("SI 15122", ["MO"], "POS 146"),
    ]
    assert (help[0]["start"], help[0]["end"]) == ("14:00", "16:00")
    assert help[0]["timezone"] == "America/New_York"


def test_a_course_says_what_it_is_about(client, db, add_course, org_factory):
    db.flush()
    assert client.get("/api/courses/15122").get_json()["about"] is None
    other = org_factory(name="15-112 Fundamentals", type="COURSE")
    db.add(Course(course_number="15112", course_name="Fundamentals", org_id=other.id))
    about = {
        "units": "12 units",
        "description": "Programs that are right.",
        "prerequisites": "15-112 or 02-120",
        "corequisites": "21-127",
    }
    db.query(Course).filter_by(course_number="15122").one().about = about
    db.flush()
    # Only one of the others has a page here.
    course = client.get("/api/courses/15122").get_json()
    assert course["about"] == {**about, "known": ["15-112"]}
