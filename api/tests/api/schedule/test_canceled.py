"""An event that is deleted while people want to go."""

from datetime import timedelta

import pytest

from app.models.models import Event
from app.models.schedule_sections import SOC_SOURCE_URL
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


@pytest.fixture
def club(
    db,
    org_factory,
    category_factory,
    user_factory,
    admin_factory,
    calendar_source_factory,
):
    """Two categories of a club, the first with a linked calendar. Bob runs it."""
    org = org_factory(name="Chess Club", type="CLUB")
    meetings, socials = (category_factory(org_id=org.id) for _ in range(2))
    bob = user_factory(email=BOB["email"], oidc_sub=BOB["sub"])
    admin_factory(user=bob, org=org)
    source = calendar_source_factory(org=org, category=meetings)
    db.commit()
    return {"org": org.id, "in": meetings.id, "out": socials.id, "source": source.id}


@pytest.mark.parametrize(
    ("what", "canceled"),
    [
        ("/calendars/{source}", ["Linked"]),
        ("/categories/{in}", ["Linked", "Meeting"]),
        ("", ["Linked", "Meeting", "Social"]),
    ],
)
def test_what_goes_with_its_place(api, hosted, go, db, club, what, canceled):  # noqa: F811
    """With its linked calendar, its category or its club."""
    for title, category in (("Linked", "in"), ("Meeting", "in"), ("Social", "out")):
        ids = {"org_id": club["org"], "category_id": club[category]}
        go(ALICE, hosted(user=BOB, title=title, **ids))
    db.query(Event).filter_by(title="Linked").update(
        {"calendar_source_id": club["source"]}
    )
    db.commit()

    path = f"/organizations/{club['org']}{what.format(**club)}"
    assert api("DELETE", path, BOB).status_code == 204
    assert sorted(title for title, *_ in _calendar(api, ALICE)) == canceled
    assert _calendar(api, CAROL) == []


def test_a_series_that_goes_with_its_category(api, hosted, go, club):  # noqa: F811
    ids = {"org_id": club["org"], "category_id": club["in"]}
    event_id = hosted(user=BOB, weekly=True, **ids)
    go(ALICE, event_id)
    go(ALICE, event_id, day=TODAY + timedelta(days=8), going=False)
    go(CAROL, event_id, day=TODAY + timedelta(days=15))
    api("DELETE", f"/organizations/{club['org']}/categories/{club['in']}", BOB)
    days = [day for _, day, _ in _calendar(api, ALICE)]
    assert days == [(TODAY + timedelta(days=n)).isoformat() for n in (1, 15, 22, 29)]
    assert [day for _, day, _ in _calendar(api, CAROL)] == [days[1]]


def test_classes_are_not_canceled_with_their_course(api, hosted, go, db, club):  # noqa: F811
    ids = {"org_id": club["org"], "category_id": club["in"]}
    event_id = hosted(user=BOB, **ids)
    go(ALICE, event_id)
    db.get(Event, event_id).source_url = SOC_SOURCE_URL
    db.commit()
    assert api("DELETE", f"/organizations/{club['org']}", BOB).status_code == 204
    assert _calendar(api, ALICE) == []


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
