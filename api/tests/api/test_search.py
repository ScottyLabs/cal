"""GET /api/search/, against Postgres because it uses DISTINCT ON."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import sessionmaker

from app.api.events import SOC_SOURCE_URL
from app.models.models import Course

NOW = datetime.now(timezone.utc)
DAY = timedelta(days=1)


@pytest.fixture
def session_factory(engine):
    connection = engine.connect()
    transaction = connection.begin()
    yield sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
    transaction.rollback()
    connection.close()


@pytest.fixture
def add_course(db, org_factory):
    def add(number, name):
        org = org_factory(name=f"{number[:2]}-{number[2:]} {name}", type="COURSE")
        db.add(Course(course_number=number, course_name=name, org_id=org.id))
        db.commit()
        return org

    return add


@pytest.fixture
def add_event(db, event_factory, occurrence_factory):
    def add(title, *starts, **kwargs):
        event = event_factory(title=title, start_datetime=starts[0], **kwargs)
        for start in starts:
            occurrence_factory(event.id, start)
        db.commit()
        return event.id

    return add


@pytest.fixture
def search(client):
    def get(term):
        resp = client.get("/api/search/", query_string={"term": term})
        assert resp.status_code == 200, resp.get_json()
        return resp.get_json()

    return get


@pytest.mark.parametrize("term", ["15-122", "15122", " 15 122 ", "15-12"])
def test_a_course_number_can_be_written_any_way(search, add_course, term):
    org = add_course("15122", "Principles of Imperative Computation")
    add_course("21122", "Integration and Approximation")

    assert search(term)["courses"] == [
        {
            "id": org.id,
            "number": "15-122",
            "name": "Principles of Imperative Computation",
        }
    ]


def test_titles_that_start_with_the_words_come_first(search, add_course):
    add_course("10101", "Intromachines and Learning")
    add_course("10301", "Introduction to Machine Learning")
    add_course("10405", "Machine Learning with Large Datasets")
    add_course("10500", "Learning about Machine Shops")
    add_course("10600", "Machine Design")

    found = [course["number"] for course in search("machine learning")["courses"]]
    assert found == ["10-405", "10-301", "10-101", "10-500"]


def test_a_club_comes_with_its_next_event(search, add_event, org_factory, add_course):
    chess = org_factory(name="CMU Chess Club", type="CLUB")
    org_factory(name="Chessboxing", type="CLUB")
    add_course("98100", "Chess")
    add_event("Blitz night", NOW - DAY, NOW + 2 * DAY, NOW + 9 * DAY, org=chess)
    add_event("Tournament", NOW + 5 * DAY, org=chess)

    boxing, club = search("chess")["clubs"]
    assert (boxing["name"], boxing["next_event"]) == ("Chessboxing", None)
    assert (club["id"], club["name"]) == (chess.id, "CMU Chess Club")
    assert club["next_event"]["title"] == "Blitz night"
    start = datetime.fromisoformat(club["next_event"]["start_datetime"])
    assert start == NOW + 2 * DAY


def test_events_are_named_matches_first_then_soonest(search, add_event, org_factory):
    host = org_factory(name="Swing Dance Club", type="CLUB")
    add_event("Budget meeting", NOW + DAY, description="Attendance is required")
    add_event("Lindy hop", NOW + 4 * DAY, org=host)
    add_event("Dance social", NOW + 3 * DAY, NOW + 10 * DAY)
    add_event("Dance class", NOW + 2 * DAY)
    add_event("Dance last year", NOW - DAY)

    events = search("dance")["events"]
    assert [event["title"] for event in events] == [
        "Dance class",
        "Dance social",
        "Lindy hop",
        "Budget meeting",
    ]
    assert (events[2]["org"], events[2]["org_type"]) == ("Swing Dance Club", "CLUB")


def test_events_leave_out_class_sections_and_removed_calendars(
    search, add_event, calendar_source_factory, category_factory, org_factory
):
    org = org_factory(name="Tutors")
    category = category_factory(org_id=org.id)
    removed = calendar_source_factory(org=org, category=category, active=False)
    add_event("15122 Lec 1", NOW + DAY, source_url=SOC_SOURCE_URL)
    add_event(
        "Old 15122 review",
        NOW + DAY,
        org=org,
        category=category,
        calendar_source_id=removed.id,
    )
    add_event("15122 review", NOW + DAY)

    assert [event["title"] for event in search("15122")["events"]] == ["15122 review"]


def test_wildcards_are_plain_text(search, add_course, org_factory):
    add_course("15122", "Principles of Imperative Computation")
    org_factory(name="Chess", type="CLUB")

    for term in ("%", "_", "-"):
        assert search(term) == {"courses": [], "clubs": [], "events": []}


@pytest.mark.parametrize("term", ["", "  ", "x" * 101])
def test_the_term_is_1_to_100_characters(client, term):
    resp = client.get("/api/search/", query_string={"term": term})

    assert resp.status_code == 400
