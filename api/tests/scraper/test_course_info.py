from datetime import date

import pytest

from app.models.models import Course
from scraper import course_info
from scraper.course_info import parse, requirements, units

TODAY = date(2026, 12, 27)


def answer(number="15-122", **more):
    """As https://course.apis.scottylabs.org/courses has it, with what we do not read left out."""
    return {
        "courseID": number,
        "coreqs": ["21-127"],
        "desc": "This course teaches imperative  programming.    NOTE: students must.",
        "prereqString": "15112 or 02120",
        "prereqs": ["15-112", "02-120"],
        "units": "12.0",
        **more,
    }


def test_what_a_course_is_about():
    assert parse(answer()) == {
        "units": "12 units",
        "description": "This course teaches imperative programming. NOTE: students must.",
        "prerequisites": "15-112 or 02-120",
        "corequisites": "21-127",
    }


@pytest.mark.parametrize(
    "description", ["TBA", "tbd.", "No course description provided.", " ", None]
)
def test_a_course_without_anything_said(description):
    nothing = {"desc": description, "prereqString": "None", "coreqs": [], "units": ""}
    assert parse(answer(**nothing)) is None
    assert parse(answer(**nothing | {"units": "9.0"})) == {
        "units": "9 units",
        "description": "",
        "prerequisites": "",
        "corequisites": "",
    }


@pytest.mark.parametrize(
    ("written", "shown"),
    [
        ("12.0", "12 units"),
        ("4.5", "4.5 units"),
        ("1.0", "1 unit"),
        ("9,12", "9 or 12 units"),
        ("3, 6,9,12", "3, 6, 9 or 12 units"),
        ("3-18", "3 - 18 units"),
        ("VAR", "Variable units"),
        ("", ""),
    ],
)
def test_units(written, shown):
    assert units(written) == shown


@pytest.mark.parametrize(
    ("written", "shown"),
    [
        ("None", ""),
        ("", ""),
        ("57163", "57-163"),
        ("(15195 or 15295) and (15122)", "(15-195 or 15-295) and 15-122"),
        ("(76106 and 76107) or (76101)", "(76-106 and 76-107) or 76-101"),
    ],
)
def test_requirements(written, shown):
    assert requirements(written) == shown


@pytest.fixture
def courses(db, mocker, org_factory):
    mocker.patch.object(course_info, "get_session", return_value=db)
    mocker.patch.object(db, "close")
    sleep = mocker.patch.object(course_info.time, "sleep")

    def add(*numbers, semester="Spring_27"):
        for number in numbers:
            org = org_factory(name=number, type="COURSE")
            db.add(
                Course(
                    course_number=number,
                    course_name=number,
                    org_id=org.id,
                    semesters=[semester],
                )
            )
        db.flush()

    add.sleep = sleep
    return add


@pytest.fixture
def api(mocker):
    """CMU Courses with these courses."""

    def has(*numbers):
        def fetch(url, params):
            asked = [n for n in params["courseID"] if n in numbers]
            return mocker.Mock(**{"json.return_value": [answer(n) for n in asked]})

        return mocker.patch.object(course_info, "fetch", side_effect=fetch)

    return has


def test_the_courses_of_the_coming_semester_are_asked_for_many_at_once(
    db, courses, api, agent_run, monkeypatch
):
    monkeypatch.setattr(course_info, "AT_ONCE", 2)
    courses("15112", "15122", "15150")
    courses("15999", semester="Fall_26")
    fetch = api("15-112", "15-122", "15-999")
    found = course_info.read(TODAY)
    assert [call.kwargs["params"]["courseID"] for call in fetch.call_args_list] == [
        ["15-112", "15-122"],
        ["15-150"],
    ]
    assert courses.sleep.call_count == 2

    course_info.save(db, agent_run(), found)
    about = {c.course_number: c.about for c in db.query(Course)}
    assert about["15122"]["units"] == "12 units"
    # CMU Courses does not have the first, and the second was not asked for.
    assert (about["15150"], about["15999"]) == (None, None)


def test_an_answer_without_most_of_the_courses_is_refused(courses, api):
    courses("15112", "15122", "15150")
    api("15-112")
    with pytest.raises(RuntimeError, match="most of the courses"):
        course_info.read(TODAY)
