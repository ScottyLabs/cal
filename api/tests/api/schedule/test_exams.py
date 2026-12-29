"""Final exams: whoever is in a section goes to its exam, and it is never a section to choose. And the evenings that a lecture is listed for, probably for its other exams."""

from datetime import timedelta

import pytest
from icalendar import Calendar

from app.models.models import Course, Event, GoingDate, Schedule, ScheduleOrg

from ..conftest import ALICE, SITE_ADMIN
from .conftest import DOHA, NOW, PITTSBURGH

ROOM = "TEP 1403"
SOON = NOW + timedelta(days=2)


@pytest.fixture
def add_exam(db, event_factory):
    def add(org, of="", start=SOON, location=PITTSBURGH, semester="Spring_27"):
        event = event_factory(
            org=org,
            title=f"15122 Final exam {of}".strip(),
            description="Principles :: 15122 Final exam",
            location=location,
            room=ROOM,
            semester=semester,
            start_datetime=start,
            end_datetime=start + timedelta(hours=3),
            kind="exam",
        )
        db.commit()
        return event

    return add


@pytest.fixture
def exams(calendar):
    """The ids of the exams on the calendar, and whether the student goes there."""
    return lambda schedule_id: {
        s["event_id"]: s["going"]
        for s in calendar(schedule_id)
        if s["section"] == "Final exam"
    }


@pytest.fixture
def put(client, bearer):
    def put(schedule_id, event, going, **day):
        change = {"event_id": event.id, "going": going, **day}
        response = client.put(
            "/api/calendar/going",
            json={"schedule_id": schedule_id, "changes": [change]},
            headers=bearer(**ALICE),
        )
        assert response.status_code == 204

    return put


def test_an_exam_of_a_section_is_in_the_week(
    add_course, add_exam, schedule, choose, exams
):
    org = add_course("Lec 1", "Lec 2", "A", "B")
    first, second = add_exam(org, "Lec 1"), add_exam(org, "Lec 2")
    mine = schedule(org)
    assert exams(mine) == {first.id: False, second.id: False}
    choose(mine, org, "Lec 2")
    assert exams(mine) == {first.id: False, second.id: True}
    choose(mine, org, "Lec 1")
    assert exams(mine) == {first.id: True, second.id: False}
    choose(mine, org, None)
    assert exams(mine) == {first.id: False, second.id: False}


def test_an_exam_of_everyone_is_in_the_week_with_any_section(
    add_course, add_exam, schedule, choose, exams
):
    org = add_course("A", "B", ("W", DOHA))
    everyone, doha = add_exam(org), add_exam(org, location=DOHA)
    last_year = add_exam(org, semester="Spring_26")
    mine = schedule(org)
    # Nobody knows yet whether they take it.
    assert not any(exams(mine).values())
    choose(mine, org, "B")
    assert exams(mine) == {everyone.id: True, doha.id: False, last_year.id: False}


def test_an_exam_looks_like_a_class_on_the_calendar(
    add_course, add_exam, schedule, calendar
):
    org = add_course("A")
    exam = add_exam(org)
    # That of the semester before has the same title, and still it does not repeat.
    add_exam(org, start=SOON - timedelta(days=7), semester="Fall_26")
    [session] = [s for s in calendar(schedule(org)) if s["event_id"] == exam.id]
    assert {
        name: session[name]
        for name in ("kind", "section", "semester", "location", "campus", "repeats")
    } == {
        "kind": "class",
        "section": "Final exam",
        "semester": "Spring_27",
        "location": ROOM,
        "campus": PITTSBURGH,
        "repeats": None,
    }
    assert session["going"] and session["every"]


def test_an_exam_is_not_a_section(
    db, client, bearer, add_course, add_exam, schedule, load
):
    org = add_course("Lec", "A")
    db.add(Course(course_number="15122", course_name="Principles", org_id=org.id))
    exam = add_exam(org)
    [term] = load(schedule(org))["terms"]
    assert [s["name"] for s in term["sections"]] == ["Lec", "A"]
    assert (term["chosen"], term["needs"]) == (["Lec", "A"], None)
    [listed] = client.get("/api/courses").get_json()["courses"]
    assert len(listed[3]) == 2

    course = client.get("/api/courses/15122").get_json()
    assert [s["name"] for s in course["terms"][0]["sections"]] == ["Lec", "A"]
    # Nor is it an office hour, and a screen in a hallway does not invite to it.
    assert course["help"] == []
    assert client.get("/api/events/next").get_json() == []
    assert client.get("/api/search").get_json()["events"] == []
    page = client.get(f"/api/events/{exam.id}/page").get_json()
    assert page == {"class_of": "15-122"}
    change = client.patch(
        f"/api/events/{exam.id}", json={"title": "x"}, headers=bearer(**SITE_ADMIN)
    )
    assert change.status_code == 400


def test_the_page_of_a_course_has_its_exams(db, client, bearer, add_course, add_exam):
    org = add_course("Lec 1", "Lec 2")
    db.add(Course(course_number="15122", course_name="Principles", org_id=org.id))
    add_exam(org, "Lec 1, Lec 2")
    add_exam(org, start=NOW - timedelta(days=9))
    expected = {
        "semester": "Spring_27",
        "campus": PITTSBURGH,
        "sections": ["Lec 1", "Lec 2"],
        "start": SOON.isoformat(),
        "end": (SOON + timedelta(hours=3)).isoformat(),
        "room": None,
    }
    path = "/api/courses/15122"
    assert client.get(path).get_json()["exams"] == [expected]
    signed_in = client.get(path, headers=bearer(**ALICE))
    assert signed_in.get_json()["exams"] == [{**expected, "room": ROOM}]


def test_a_course_says_that_no_exam_of_the_semester_is_known_yet(
    db, client, add_course, add_exam
):
    org, other = add_course("A"), add_course("B", name="15-150 Functions")
    db.add(Course(course_number="15122", course_name="Principles", org_id=org.id))
    db.commit()

    def unknown():
        return client.get("/api/courses/15122").get_json()["exams_unknown"]

    add_exam(other, semester="Fall_26")
    assert unknown() == ["Spring_27"]
    # Then a course that is not among them has none.
    add_exam(other)
    assert unknown() == []


def test_a_semester_goes_on_until_the_exam(
    db, client, add_course, add_exam, schedule, load
):
    org = add_course(("A", PITTSBURGH, "Spring_27", -1))
    db.add(Course(course_number="15122", course_name="Principles", org_id=org.id))
    db.commit()
    mine = schedule(org)
    assert client.get("/api/courses/15122").get_json()["last_offered"] == "Spring_27"
    assert load(mine)["terms"] == []
    exam = add_exam(org)
    course = client.get("/api/courses/15122").get_json()
    assert (course["last_offered"], len(course["terms"])) == (None, 1)
    assert load(mine)["terms"][0]["chosen"] == ["A"]
    exam.semester = "Fall_26"
    db.commit()
    assert load(mine)["terms"] == []


@pytest.mark.parametrize("with_day", [True, False])
def test_someone_can_say_that_they_do_not_go(
    db, add_course, add_exam, schedule, choose, exams, put, with_day
):
    org = add_course("Lec 1", "Lec 2")
    exam = add_exam(org)
    mine = schedule(org)
    choose(mine, org, "Lec 1")
    day = {"day": SOON.date().isoformat()} if with_day else {}
    put(mine, exam, False, **day)
    assert exams(mine) == {exam.id: False}
    put(mine, exam, True, **day)
    assert exams(mine) == {exam.id: True}
    assert db.query(GoingDate).count() == 0
    # What was said was about the exam of the section before.
    put(mine, exam, False, **day)
    choose(mine, org, "Lec 2")
    assert exams(mine) == {exam.id: True}


def test_an_exam_is_in_the_feed(client, bearer, add_course, add_exam, schedule):
    org = add_course("A")
    exam = add_exam(org, "A")
    path = f"/api/schedules/{schedule(org)}/feed"
    token = client.post(path, headers=bearer(**ALICE)).get_json()["token"]
    feed = Calendar.from_ical(client.get(f"/api/feeds/{token}.ics").data)
    [event] = [
        event for event in feed.walk("VEVENT") if event["uid"].startswith(f"{exam.id}-")
    ]
    assert (event["summary"], event["location"], event["description"]) == (
        "15-122 Final exam",
        ROOM,
        "Principles\nhttp://localhost:3000/courses/15-122",
    )


def test_an_exam_is_in_google(
    db, client, google, bearer, add_course, add_exam, schedule
):
    org = add_course("A")
    exam = add_exam(org)
    schedule(org)
    with client.session_transaction() as session:
        session["credentials"] = {
            "token": "t",
            "refresh_token": "r",
            "expiry": "2099-01-01T00:00:00Z",
        }
    assert client.post("/api/google/sync", headers=bearer(**ALICE)).status_code == 200
    [body] = [
        event
        for calendar in google.calendars.values()
        for event in calendar.values()
        if event["extendedProperties"]["private"]["cmucalId"] == str(exam.id)
    ]
    assert (body["summary"], body["location"]) == ("15-122 Final exam", ROOM)


def test_an_exam_keeps_the_followers_of_a_club_busy(
    db, add_course, add_exam, user_factory
):
    from app.models.free_times import class_ids

    org = add_course("Lec 1", "Lec 2")
    exams = [add_exam(org, name) for name in ("Lec 1", "Lec 2")]
    user = user_factory(email="x@andrew.cmu.edu")
    schedule = Schedule(user_id=user.id, semester="Spring_27")
    db.add(schedule)
    db.flush()
    link = ScheduleOrg(schedule_id=schedule.id, org_id=org.id)
    link.sections = {"Spring_27": ["Lec 2"]}
    db.add(link)
    db.commit()
    lecture = db.query(Event).filter_by(title="15122 Lec 2").one()
    assert class_ids(db, Schedule.id == schedule.id) == {
        user.id: {lecture.id, exams[1].id}
    }


def test_an_evening_of_a_lecture_is_only_in_the_week_of_who_wants_it(
    db, add_course, schedule, choose, load, calendar, put
):
    org = add_course("Lec 1", "Lec 2", "A")
    evening = add_course.section(org, "evening")
    evening.kind, evening.title = "evening", "15122 Lec 1"
    evening.start_datetime += timedelta(hours=1)
    db.commit()
    mine = schedule(org)
    choose(mine, org, "Lec 1")

    def dates():
        return [s["going"] for s in calendar(mine) if s["event_id"] == evening.id]

    [lecture, *_] = load(mine)["terms"][0]["sections"]
    assert len(lecture["meetings"]) == 1
    assert [one["next"]["event_id"] for one in lecture["evenings"]] == [evening.id]
    assert dates() and not any(dates())

    put(mine, evening, True, day=lecture["evenings"][0]["next"]["day"])
    assert dates().count(True) == 1
    put(mine, evening, True)
    assert all(dates())
    # Like a class that was moved, it was for that lecture.
    choose(mine, org, "Lec 2")
    assert not any(dates())
