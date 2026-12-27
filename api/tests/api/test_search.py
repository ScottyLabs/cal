"""GET /api/search/, against Postgres because it uses DISTINCT ON."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import sessionmaker

from app.models.models import Course
from app.models.schedule_sections import SOC_SOURCE_URL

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
    def add(title, *starts, length=timedelta(hours=1), **kwargs):
        event = event_factory(title=title, start_datetime=starts[0], **kwargs)
        for start in starts:
            occurrence_factory(event.id, start, length)
        db.commit()
        return event.id

    return add


@pytest.fixture
def search(client):
    def get(term):
        resp = client.get("/api/search", query_string={"term": term})
        assert resp.status_code == 200, resp.get_json()
        return resp.get_json()

    return get


@pytest.mark.parametrize(
    "term",
    [
        "15-122",
        "15122",
        " 15 122 ",
        "15-12",
        "15-122 Principles of Imperative Computation",
        "imperative 15122",
    ],
)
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


def test_the_last_digits_find_the_biggest_course_first(search, add_course, add_event):
    add_course("12201", "Geology")
    add_course("09122", "Molecular Tools")
    big = add_course("15122", "Principles of Imperative Computation")
    add_event("Lecture 1", NOW, org=big)

    found = [course["number"] for course in search("122")["courses"]]
    assert found == ["15-122", "09-122", "12-201"]


def test_words_match_from_their_start_and_whole_names_come_first(search, add_course):
    add_course("10101", "Intromachines and Learning")
    add_course("10201", "Machine Learnings")
    add_course("10301", "Introduction to Machine Learning")
    add_course("10405", "Machine Learning with Large Datasets")
    add_course("10500", "Learning about Machine Shops")
    add_course("10600", "Machine Design")

    found = [course["number"] for course in search("machine learning")["courses"]]
    assert found == ["10-405", "10-301", "10-201", "10-500"]


@pytest.mark.parametrize("term", ["physics 1", "physics i", "Physics I"])
def test_a_numeral_is_a_word_of_its_own(search, add_course, term):
    add_course("12787", "Physics-Informed Machine Learning")
    first = add_course("33141", "Physics I for Engineering Students")
    add_course("33142", "Physics II for Engineering Students")
    assert [course["id"] for course in search(term)["courses"]] == [first.id]


def test_clubs_are_found_by_name_then_topic_then_description(search, org_factory):
    org_factory(name="Start Up Club", type="CLUB", description="We start things")
    org_factory(name="Zine Makers", type="CLUB", description="Print, art and paper.")
    org_factory(name="Crochet Club", type="CLUB", tags=["Hobby", "Fine Arts"])
    org_factory(name="Artists of CMU", type="CLUB")
    org_factory(name="Pottery and Art", type="CLUB")

    assert [club["name"] for club in search("art")["clubs"]] == [
        "Pottery and Art",
        "Artists of CMU",
        "Crochet Club",
        "Zine Makers",
    ]
    assert [club["name"] for club in search("crochet hobby")["clubs"]] == [
        "Crochet Club"
    ]


@pytest.mark.parametrize(
    "term", ["agape mens", "AGAP\u00c9 Men's", "agap\u00e9 men\u2019s"]
)
def test_accents_and_apostrophes_do_not_matter(search, org_factory, term):
    club = org_factory(name="Agap\u00e9 Men's Choir", type="CLUB")

    assert [found["id"] for found in search(term)["clubs"]] == [club.id]


def test_a_club_comes_with_its_logo(search, org_factory, add_course):
    chess = org_factory(name="CMU Chess Club", type="CLUB")
    chess.logo_url = "https://logo.test"
    boxing = org_factory(name="Chessboxing", type="CLUB")
    add_course("98100", "Chess")

    assert search("chess")["clubs"] == [
        {"id": chess.id, "name": "CMU Chess Club", "logo": "https://logo.test"},
        {"id": boxing.id, "name": "Chessboxing", "logo": None},
    ]


def test_events_match_by_title_then_host_then_topic_and_the_soonest_comes_first(
    search, add_event, org_factory
):
    host = org_factory(name="Swing Dance Club", type="CLUB")
    host.logo_url = "https://logo.test"
    add_event("Budget meeting", NOW + DAY, description="Attendance is required")
    add_event("Showcase", NOW + DAY, description="Performance, Dance")
    add_event("Lindy hop", NOW + 4 * DAY, org=host)
    add_event("Swing dance social", NOW + 3 * DAY, NOW + 10 * DAY)
    add_event("Dance class", NOW + 5 * DAY)
    add_event("Dance marathon", NOW - DAY, length=2 * DAY)
    add_event("Dance last year", NOW - DAY)

    events = search("dance")["events"]
    assert [event["title"] for event in events] == [
        "Dance marathon",
        "Swing dance social",
        "Dance class",
        "Lindy hop",
        "Showcase",
    ]
    assert (events[3]["org"], events[3]["org_type"]) == ("Swing Dance Club", "CLUB")
    assert events[3]["logo"] == "https://logo.test"


def test_the_placeholder_for_a_private_location_is_not_searched(search, add_event):
    add_event("Chess", NOW + DAY, location="See TartanConnect")
    add_event("Go", NOW + DAY, location="Tartan Lounge")

    assert [event["title"] for event in search("tartan")["events"]] == ["Go"]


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
    add_event("15-122 review", NOW + DAY)

    assert [event["title"] for event in search("15122")["events"]] == ["15-122 review"]


def test_wildcards_are_plain_text(search, add_course, org_factory):
    add_course("15122", "Principles of Imperative Computation")
    org_factory(name="Chess", type="CLUB")

    for term in ("%", "_", "-"):
        assert search(term) == {"courses": [], "clubs": [], "events": []}


@pytest.mark.parametrize("term", ["", "  ", "x" * 101])
def test_the_term_is_1_to_100_characters(client, term):
    resp = client.get("/api/search", query_string={"term": term})

    assert resp.status_code == 400
