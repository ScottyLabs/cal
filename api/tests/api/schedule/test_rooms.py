"""Rooms are for people from CMU: whoever is signed in sees the room of a class as its place, and nobody else gets it."""

import re

import pytest
from icalendar import Calendar

from app.models.models import Course, Event
from app.models.schedule_sections import EXAMS_URL

from ..conftest import ALICE, SITE_ADMIN
from .conftest import PITTSBURGH

ROOM = "GHC 4401"


@pytest.fixture
def course(db, add_course, occurrences):
    """15-122 with a room for section A and none for B."""
    org = add_course("A", "B")
    db.add(Course(course_number="15122", course_name="Principles", org_id=org.id))
    db.query(Event).filter_by(title="15122 A").one().room = ROOM
    occurrences()
    return org


def url_of(rule, course, event):
    """The address of a route about this course or class."""
    values = {
        "event_id": event.id,
        "category_id": event.category_id,
        "org_id": course.id,
        "number": "15122",
        "course_number": "15122",
    }
    return re.sub(r"<(?:\w+:)?(\w+)>", lambda m: str(values.get(m[1], 1)), rule.rule)


def test_nobody_gets_a_room_without_signing_in(app, client, db, course, bearer):
    event = db.query(Event).filter_by(title="15122 A").one()
    public = []
    for rule in app.url_map.iter_rules():
        if "GET" not in rule.methods or rule.endpoint.startswith(("google", "static")):
            continue
        response = client.get(
            url_of(rule, course, event),
            query_string={"term": ROOM, "start": "2027-01-01", "end": "2027-02-01"},
        )
        assert ROOM not in response.text, rule.rule
        if response.status_code == 200:
            public.append(rule.endpoint)
        else:
            # These are for who has the link, and this is not one.
            by_link = rule.endpoint in (
                "feeds.get_feed",
                "pictures.get_picture",
                "pictures.get_logo",
                "emails.unsubscribe",
            )
            expected = 404 if by_link else 401
            assert response.status_code == expected, rule.rule
    assert {
        "campus.course",
        "organizations.get_summary",
        "organizations.get_summary",
        "search.search",
    } <= set(public)

    # Someone with an account that is not from CMU counts as nobody.
    outsider = bearer(sub="sub-x", email="x@example.com")
    response = client.get("/api/courses/15122", headers=outsider)
    assert response.status_code == 200 and ROOM not in response.text


def test_nobody_gets_the_room_of_an_exam_without_signing_in(
    app, client, db, course, bearer, event_factory
):
    """The PDF is public. Still the rule is the same as for classes, so that nobody has to know two."""
    exam = event_factory(
        org=course, title="15122 Final exam", room=ROOM, source_url=EXAMS_URL
    )
    db.query(Event).filter_by(title="15122 A").one().room = None
    db.commit()
    test_nobody_gets_a_room_without_signing_in(app, client, db, course, bearer)
    assert client.get(f"/api/events/{exam.id}/page").get_json() == {
        "class_of": "15-122"
    }


def test_public_answers_still_name_the_campus(client, db, course):
    event = db.query(Event).filter_by(title="15122 A").one()

    page = client.get("/api/courses/15122").get_json()
    [a, b] = page["terms"][0]["sections"]
    assert (a["location"], b["location"]) == (PITTSBURGH, PITTSBURGH)
    assert a["meetings"][0]["room"] is None

    assert client.get(f"/api/events/{event.id}").status_code == 401


def test_the_room_is_the_place_on_the_calendar(course, schedule, calendar):
    sessions = calendar(schedule(course))
    assert {s["section"]: (s["location"], s["campus"]) for s in sessions} == {
        "A": (ROOM, PITTSBURGH),
        "B": (PITTSBURGH, PITTSBURGH),
    }


def test_the_course_has_its_rooms(client, bearer, course, schedule, load):
    page = client.get("/api/courses/15122", headers=bearer(**ALICE))
    for terms in (page.get_json()["terms"], load(schedule(course))["terms"]):
        assert {
            s["name"]: (s["location"], s["meetings"][0]["room"])
            for s in terms[0]["sections"]
        } == {"A": (PITTSBURGH, ROOM), "B": (PITTSBURGH, None)}


def test_the_feed_of_a_schedule_has_the_room(client, bearer, course, schedule, choose):
    schedule_id = schedule(course)
    choose(schedule_id, course, "A")
    path = f"/api/schedules/{schedule_id}/feed"
    token = client.post(path, headers=bearer(**ALICE)).get_json()["token"]
    feed = client.get(f"/api/feeds/{token}.ics")
    [event] = Calendar.from_ical(feed.data).walk("VEVENT")
    assert event["location"] == ROOM


def test_a_class_is_not_changed_here(client, bearer, db, course):
    """Every page of the course reads its section from its title, and its campus from its place."""
    event = db.query(Event).filter_by(title="15122 A").one()
    user = {"headers": bearer(**SITE_ADMIN)}
    for change in (
        {"title": "Lecture"},
        {"location": "WEH 7500"},
        {"guest_list": True},
    ):
        response = client.patch(f"/api/events/{event.id}", json=change, **user)
        assert response.status_code == 400
        assert "Schedule of Classes" in response.get_json()["error"]
    assert client.delete(f"/api/events/{event.id}", **user).status_code == 400
    assert client.get("/api/courses/15-122").status_code in (200, 404)
