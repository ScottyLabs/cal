"""What is on, for people who are not signed in and for the screens."""

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.api.campus import EVENTS_PER_DAY, FULL_WEEK
from tests.api.conftest import ALICE

CAMPUS = ZoneInfo("America/New_York")
TODAY = datetime.now(CAMPUS).date()


@pytest.fixture
def club(org_factory):
    return org_factory(name="Origami Club", type="CLUB")


@pytest.fixture
def add(db, club, event_factory, occurrence_factory):
    def add(title, day, hour=12, org=None, **kwargs):
        start = datetime.combine(TODAY + timedelta(days=day), time(hour), CAMPUS)
        event = event_factory(
            org=org or club, title=title, start_datetime=start, **kwargs
        )
        occurrence_factory(event.id, start)
        db.commit()

    return add


@pytest.fixture
def campus(client):
    def get(**kwargs):
        response = client.get("/api/events/campus", **kwargs)
        assert response.status_code == 200
        return response.get_json()

    return get


def titles(body):
    return [event["title"] for event in body["events"]]


def test_anyone_gets_only_what_the_page_shows(client, add, club):
    club.logo_url = "https://logos.test/origami.png"
    add("Folding night", 1, description="Bring paper", source_url="https://x.test")

    response = client.get("/api/events/campus")

    [event] = response.get_json()["events"]
    assert set(event) == {
        "id",
        "title",
        "start_datetime",
        "end_datetime",
        "is_all_day",
        "event_timezone",
        "location",
        "org_id",
        "org",
        "org_type",
        "logo",
        "cohost",
        "poster",
        "picture",
    }
    assert (event["org_id"], event["org"], event["org_type"], event["logo"]) == (
        club.id,
        "Origami Club",
        "CLUB",
        "https://logos.test/origami.png",
    )
    assert response.headers["Cache-Control"] == "public, max-age=540"


def test_the_answer_is_the_same_when_signed_in(campus, add, bearer):
    add("Folding night", 1)
    assert campus(headers=bearer(**ALICE)) == campus()


def test_no_classes_past_events_or_switched_off_calendars(
    db, campus, add, club, org_factory, category_factory, calendar_source_factory
):
    add("Lecture", 1, org=org_factory(name="15-122 Imperative", type="COURSE"))
    add("Yesterday", -1)
    source = calendar_source_factory(
        org=club, category=category_factory(org_id=club.id)
    )
    source.active = False
    add("Switched off", 1, calendar_source_id=source.id)
    add("Folding night", 2)

    assert titles(campus()) == ["Folding night"]


def test_campus_groups_hold_events_too(campus, add, org_factory):
    add("Career fair", 1, org=org_factory(name="Career Center", type="GROUP"))
    assert titles(campus()) == ["Career fair"]


def test_a_quiet_week_gives_way_to_the_next_full_one(campus, add):
    add("Lonely", 1)
    for n in range(FULL_WEEK):
        add(f"Busy {n}", 14 + n % 7)
        add(f"Later {n}", 21 + n % 7)

    body = campus()

    assert body["start"] == (TODAY + timedelta(days=14)).isoformat()
    assert len(body["events"]) == FULL_WEEK
    assert all(title.startswith("Busy") for title in titles(body))


def test_the_fullest_week_when_none_is_full(campus, add):
    add("One", 1)
    add("Two", 8)
    add("Three", 9)

    body = campus()

    assert body["start"] == (TODAY + timedelta(days=7)).isoformat()
    assert titles(body) == ["Two", "Three"]


def test_the_calendar_of_anyone(client, add, org_factory):
    course = org_factory(name="15-122 Principles", type="COURSE")
    person = org_factory(name="person 9", type="PERSON")
    add("Tomorrow", 1)
    add("15122 A", 1, org=course, kind="class")
    add("My party", 1, org=person)
    add("Next week", 8)
    days = {"start": TODAY.isoformat(), "end": (TODAY + timedelta(days=7)).isoformat()}

    response = client.get("/api/calendar/campus", query_string=days)

    assert response.headers["Cache-Control"] == "public, max-age=300"
    [session] = response.get_json()
    assert (session["title"], session["going"]) == ("Tomorrow", False)
    assert client.get("/api/calendar/campus?start=2027-01-01").status_code == 400


def test_a_day_is_capped_and_late_evening_stays_on_its_campus_day(campus, add):
    for n in range(EVENTS_PER_DAY + 3):
        add(f"Event {n}", 1, hour=10 + n)
    add("Late", 2, hour=23)
    for n in range(FULL_WEEK):
        add(f"Rest {n}", 3 + n % 4)

    shown = titles(campus())

    assert len([t for t in shown if t.startswith("Event")]) == EVENTS_PER_DAY
    assert "Late" in shown


def test_a_full_day_shows_a_mix_of_who_holds_something(campus, add, org_factory):
    physics, opera = (
        org_factory(name=name, type="GROUP") for name in ("Physics", "Opera")
    )
    for n in range(EVENTS_PER_DAY):
        add(f"Seminar {n}", 1, hour=8 + n, org=physics)
    add("Hansel und Gretel", 1, hour=19, org=opera)
    add("Folding", 1, hour=18)
    add("More folding", 1, hour=20)

    shown = titles(campus())

    assert len(shown) == EVENTS_PER_DAY
    assert {"Hansel und Gretel", "Folding", "More folding"} <= set(shown)
    # In order of time.
    assert shown[-3:] == ["Folding", "Hansel und Gretel", "More folding"]


def test_a_screen_gets_what_is_on_now_and_next(client, db, add, org_factory):
    now = datetime.now(CAMPUS)
    course = org_factory(name="15-122 Principles", type="COURSE")
    person = org_factory(name="person 9", type="PERSON")
    add("Tomorrow", 1)
    add("Office Hours", 1, hour=9, org=course)
    add("15122 A", 1, org=course, kind="class")
    add("My party", 1, org=person)
    add("All day", 1, is_all_day=True)
    add("In two weeks", 14)
    add("Yesterday", -1)

    response = client.get("/api/events/next")

    assert response.headers["Cache-Control"] == "public, max-age=0"
    found = response.get_json()
    assert [(e["title"], e["is_help"]) for e in found] == [
        ("Office Hours", True),
        ("Tomorrow", False),
    ]
    assert datetime.fromisoformat(found[0]["start"]) > now
