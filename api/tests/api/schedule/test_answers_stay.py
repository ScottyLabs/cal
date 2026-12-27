"""Who goes to something still does after its host changes when it is."""

from datetime import timedelta

import pytest

from app.models.models import Event, GoingDate, GoingTitle

from ..conftest import ALICE, BOB
from .test_hosting import (  # noqa: F401
    TODAY,
    WEEK,
    api,
    at,
    edit,
    go,
    host,
    hosted,
    page,
)

SOON = TODAY + timedelta(days=1)


@pytest.fixture
def goes(page):  # noqa: F811
    return lambda event_id, day: page(event_id, day, ALICE)["you"]["going"]


def times(day):
    return {
        "start_datetime": at(day).isoformat(),
        "end_datetime": (at(day) + timedelta(hours=1)).isoformat(),
    }


def test_a_weekly_meeting_that_moves_to_another_day(hosted, go, edit, goes):  # noqa: F811
    meeting = hosted(weekly=True)
    go(ALICE, meeting, SOON + WEEK)
    later = SOON + timedelta(days=1)
    assert edit(meeting, **times(later)).status_code == 200
    assert [goes(meeting, later + n * WEEK) for n in range(3)] == [False, True, False]


def test_a_date_that_was_skipped_stays_skipped(hosted, go, edit, goes):  # noqa: F811
    meeting = hosted(weekly=True)
    go(ALICE, meeting)
    go(ALICE, meeting, SOON + WEEK, going=False)
    earlier = TODAY
    assert edit(meeting, **times(earlier)).status_code == 200
    assert [goes(meeting, earlier + n * WEEK) for n in range(3)] == [True, False, True]


def test_an_event_that_starts_to_repeat(hosted, go, edit, goes, db):  # noqa: F811
    event_id = hosted()
    go(ALICE, event_id)
    weekly = {"frequency": "WEEKLY", "count": 3}
    assert edit(event_id, repeats=weekly).status_code == 200
    # They said yes to one evening, not to every week.
    assert [goes(event_id, SOON + n * WEEK) for n in range(3)] == [True, False, False]


def test_an_event_that_no_longer_repeats(hosted, go, edit, page, db):  # noqa: F811
    event_id = hosted(weekly=True)
    go(ALICE, event_id, SOON + WEEK)
    go(BOB, event_id, SOON)
    response = edit(event_id, repeats=None, title="Once")
    assert response.status_code == 200, response.get_json()
    assert page(event_id, None, ALICE)["you"]["going"] is False
    assert page(event_id, None, BOB)["you"]["going"] is True


def test_the_same_time_or_place_changes_nothing(hosted, go, edit, goes, db):  # noqa: F811
    meeting = hosted(weekly=True)
    go(ALICE, meeting, SOON + WEEK)
    edit(meeting, location="Wean 7500")
    assert goes(meeting, SOON + WEEK)
    assert db.query(GoingDate).count() == 1


def test_one_date_of_a_meeting_gets_another_name(world, hosted, go, edit, page, db):  # noqa: F811
    dates = [
        hosted(org_id=world["org1"], title="Practice", start=at(SOON + n * WEEK))
        for n in range(3)
    ]
    go(ALICE, dates[0], going=True)
    assert db.query(GoingTitle).count() == 1
    edit(dates[1], title="Practice with snacks")
    assert [page(id_, None, ALICE)["you"]["going"] for id_ in dates] == [True] * 3


def test_a_guest_list_or_poster_does_not_stop_an_import(world, hosted, edit, db):  # noqa: F811
    event_id = hosted(org_id=world["org1"])
    event = db.get(Event, event_id)
    event.source_url, event.user_edited = "https://tartanconnect.cmu.edu/1", None
    event.description = None
    db.commit()
    # The form sends everything it has, and an empty text for none.
    edit(event_id, guest_list=True, poster=3, title="Board games", description="")
    db.expire_all()
    assert (event.guest_list, event.user_edited) == (True, None)
    edit(event_id, title="Chess")
    db.expire_all()
    assert db.get(Event, event_id).user_edited


def test_the_same_event_twice_says_so(host):  # noqa: F811
    assert host().status_code == 201
    again = host()
    assert again.status_code == 409
    assert again.get_json()["error"] == "This event already exists"


@pytest.mark.parametrize(
    "repeats",
    [
        {"frequency": "DAILY", "by_month": 2, "by_month_day": 30},
        {"frequency": "YEARLY", "by_month": 2, "by_month_day": 30},
        {"frequency": "MONTHLY", "by_month_day": 32},
        {"frequency": "MONTHLY", "by_day": ["5MO"]},
        {"frequency": "WEEKLY", "by_day": ["XX"]},
        {"frequency": "WEEKLY", "interval": 0},
        {"frequency": "WEEKLY", "interval": -1},
        {"frequency": "WEEKLY", "until": "soon"},
    ],
)
def test_days_that_never_come_are_refused_at_once(host, repeats):  # noqa: F811
    assert host(repeats={"count": 1, **repeats}).status_code == 400
