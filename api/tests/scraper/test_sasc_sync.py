import pathlib
from datetime import timedelta

import pytest

from app.models.models import (
    Cancellation,
    Category,
    Event,
    EventOccurrence,
    GoingDate,
    UserSavedEvent,
)
from app.services.import_blocks import block_import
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
    assert ("Supplemental Instruction 03-121", "POS 282") in {
        (key[0], key[3]) for key in after
    }


def test_titles_written_in_another_way_keep_their_rows_and_who_goes_there(
    db, save, schedule, user_factory
):
    ids = sorted(save(schedule).values())
    categories = db.query(Category.id).order_by(Category.id).all()
    # As they were until December 2026.
    for event in db.query(Event):
        number = event.title.rpartition(" ")[2].replace("-", "")
        event.title = f"SI {number}"
        for date in event.event_occurrences:
            date.title = event.title
    user = user_factory()
    day = db.query(EventOccurrence).filter_by(event_id=ids[0]).first().start_datetime
    db.add_all(
        [
            UserSavedEvent(user_id=user.id, event_id=ids[1]),
            GoingDate(user_id=user.id, event_id=ids[0], day=day.date(), going=True),
        ]
    )
    db.commit()

    after = save(schedule)
    assert sorted(after.values()) == ids
    assert all(title.startswith("Supplemental Instruction ") for title, *_ in after)
    assert (
        not db.query(EventOccurrence).filter(EventOccurrence.title.like("SI %")).count()
    )
    assert db.query(UserSavedEvent.event_id).all() == [(ids[1],)]
    assert db.query(GoingDate.event_id).all() == [(ids[0],)]
    assert db.query(Cancellation).count() == 0
    assert db.query(Category.id).order_by(Category.id).all() == categories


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


@pytest.mark.parametrize("change", ["title", "location", "start_datetime"])
def test_a_session_that_was_edited_and_then_canceled_here_stays_canceled(
    db, save, schedule, change
):
    """Only that one of its course, although all of them have one link."""
    before = set(save(schedule).values())
    event = db.get(Event, max(before))
    value = getattr(event, change)
    later = value + timedelta(hours=1) if change == "start_datetime" else "Review"
    setattr(event, change, later)
    event.user_edited = [1]
    db.flush()
    block_import(db, event, was_canceled=False)
    db.delete(event)
    db.flush()
    for _ in range(2):
        assert set(save(schedule).values()) == before - {max(before)}
