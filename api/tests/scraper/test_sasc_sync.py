import pathlib

import pytest

from app.models.models import Category, Event, EventOccurrence, Organization
from scraper import sasc
from scraper.sasc import SI, parse_si_page

FIXTURES = pathlib.Path(__file__).parent / "fixtures"


@pytest.fixture
def schedule():
    return parse_si_page((FIXTURES / "sasc_si_fall_2026.html").read_text())


@pytest.fixture
def save(db, agent_run):
    """Saves a schedule, and returns {what identifies a session: its id}."""

    def save(schedule):
        sasc.save(db, agent_run("si"), SI, schedule)
        db.expire_all()
        return {
            (e.title, e.semester, e.start_datetime, e.location): e.id
            for e in db.query(Event)
        }

    return save


def test_saving_again_changes_nothing(db, save, schedule):
    first = save(schedule)
    assert len(first) == len(schedule.sessions)
    assert db.query(EventOccurrence).count() > 9 * len(first)
    assert save(schedule) == first
    assert db.query(Organization).one().name == "SASC"
    assert db.query(Category).count() == 4


def test_a_session_taken_off_the_page_is_deleted(save, schedule):
    before = save(schedule)
    after = save(schedule._replace(sessions=schedule.sessions[1:]))
    assert len(after) == len(before) - 1
    assert after.items() <= before.items()


def test_a_page_that_lost_most_sessions_deletes_nothing(save, schedule, logs):
    before = save(schedule)
    assert save(schedule._replace(sessions=schedule.sessions[:1])) == before
    assert "8 events are missing" in logs.text


def test_a_session_that_moves_rooms_keeps_its_row(save, schedule):
    before = save(schedule)
    moved = schedule.sessions[0]._replace(location="POS 282")
    after = save(schedule._replace(sessions=[moved, *schedule.sessions[1:]]))
    assert set(after.values()) == set(before.values())
    assert ("SI 03121", "POS 282") in {(key[0], key[3]) for key in after}


def test_what_cannot_be_read_may_be_what_is_missing(save, schedule, logs):
    before = save(schedule)
    unreadable = ["03121 Mondays @ TBA"]
    schedule = schedule._replace(sessions=schedule.sessions[1:], unreadable=unreadable)
    assert save(schedule) == before
    assert "Could not read a part of" in logs.text and unreadable[0] in logs.text


def test_the_next_semester_leaves_the_last_one_alone(save, schedule):
    fall = save(schedule)
    both = save(schedule._replace(semester="Spring_27"))
    assert len(both) == 2 * len(fall)
    assert fall.items() <= both.items()
