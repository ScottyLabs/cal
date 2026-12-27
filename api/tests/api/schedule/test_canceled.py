"""An event that is deleted while people want to go."""

from datetime import timedelta

from app.models.models import Event
from app.services.save_events import sync

from ..conftest import ALICE, BOB, CAROL
from .test_hosting import TODAY, api, go, host, hosted, page  # noqa: F401


def _calendar(api, user, days=30):  # noqa: F811
    found = api(
        "GET", f"/calendar?start={TODAY}&end={TODAY + timedelta(days=days)}", user
    ).get_json()
    return [
        (session["title"], session["day"], session["going"])
        for session in found
        if session.get("canceled")
    ]


def test_everyone_who_goes_sees_that_it_is_canceled(api, hosted, go):  # noqa: F811
    event_id = hosted(user=BOB)
    go(ALICE, event_id)
    assert api("DELETE", f"/events/{event_id}", BOB).status_code == 204

    tomorrow = (TODAY + timedelta(days=1)).isoformat()
    assert _calendar(api, ALICE) == [("Board games", tomorrow, False)]
    assert _calendar(api, CAROL) == []
    # The host knows.
    assert _calendar(api, BOB) == []

    answer = api("GET", f"/events/{event_id}/page").get_json()
    assert (answer["canceled"], answer["day"]) == ("Board games", tomorrow)


def test_a_series_leaves_the_dates_that_someone_goes_to(api, hosted, go):  # noqa: F811
    event_id = hosted(user=BOB, weekly=True)
    go(ALICE, event_id, day=TODAY + timedelta(days=8))
    api("DELETE", f"/events/{event_id}", BOB)
    assert [day for _, day, _ in _calendar(api, ALICE)] == [
        (TODAY + timedelta(days=8)).isoformat()
    ]


def test_an_event_nobody_goes_to_leaves_nothing(api, hosted):  # noqa: F811
    event_id = hosted(user=BOB)
    api("DELETE", f"/events/{event_id}", BOB)
    assert api("GET", f"/events/{event_id}/page").status_code == 404


def test_an_event_that_its_source_takes_down(api, hosted, go, db):  # noqa: F811
    event_id = hosted(user=BOB)
    go(ALICE, event_id)
    event = db.get(Event, event_id)
    event.source_url, event.user_edited = "https://club.test/1", None
    db.commit()
    sync(db, None, [], Event.source_url == "https://club.test/1", (), whole=True)
    db.commit()
    assert len(_calendar(api, ALICE)) == 1
