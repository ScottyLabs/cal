"""An event that is deleted while people want to go."""

from datetime import timedelta

import pytest
from sqlalchemy import update

from app.models.models import Event, Update
from app.services.save_events import Listing, sync
from app.services.updates import HOLD

from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN
from .test_hosting import JPEG, TODAY, api, go, host, hosted, page, upload  # noqa: F401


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


@pytest.mark.parametrize("is_listed", [True, False])
def test_the_poster_that_people_know_it_by_stays(
    client,
    api,  # noqa: F811
    hosted,  # noqa: F811
    go,  # noqa: F811
    upload,  # noqa: F811
    is_listed,
):
    """Of one date and then of all of them, also when another one was uploaded in between. Without the link of an event that is not listed, nobody finds it."""
    event_id = hosted(user=BOB, weekly=True, is_listed=is_listed)
    key = api("GET", f"/events/{event_id}/page", BOB).get_json()["key"]
    go(ALICE, event_id, key=key)
    first, second = (TODAY + timedelta(days=days) for days in (1, 8))
    pictures = []
    for day, only in ((first, True), (second, False)):
        pictures.append(upload(event_id).get_json()["picture"])
        dates = {"from": day.isoformat(), "only": only}
        assert api("DELETE", f"/events/{event_id}", BOB, dates=dates).status_code == 204

    for day, picture in zip((first, second), pictures, strict=True):
        path = f"/events/{event_id}/page?day={day}"
        assert api("GET", path, ALICE).get_json()["picture"] == picture
        assert client.get(f"/api/pictures/{picture}").data == JPEG
        assert api("GET", path).status_code == (200 if is_listed else 404)
        found = api("GET", f"{path}&key={key}").get_json()
        assert (found["picture"], found["is_listed"]) == (picture, is_listed)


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
        ("", ["Linked", "Meeting", "Social"]),
    ],
)
def test_what_goes_with_its_place(api, hosted, go, db, club, what, canceled):  # noqa: F811
    """With its linked calendar or its club."""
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


@pytest.mark.parametrize(
    ("number", "what", "user", "told"),
    [
        (3, "", BOB, 1),
        # However many there are, its own people mean it.
        (6, "", BOB, 1),
        (6, "", SITE_ADMIN, 0),
        # Another calendar with the same events may come next.
        (5, "/calendars/{source}", BOB, 1),
        (6, "/calendars/{source}", BOB, 0),
    ],
)
def test_who_goes_hears_once_of_all_that_is_taken_down(
    api,  # noqa: F811
    hosted,  # noqa: F811
    go,  # noqa: F811
    db,
    club,
    number,
    what,
    user,
    told,
):
    ids = {"org_id": club["org"], "category_id": club["in"]}
    for i in range(number):
        go(ALICE, hosted(user=BOB, title=f"Game {i}", **ids))
    db.query(Event).update({"calendar_source_id": club["source"]})
    db.commit()
    path = f"/organizations/{club['org']}{what.format(**club)}"
    assert api("DELETE", path, user).status_code == 204

    db.execute(update(Update).values(ready_at=Update.ready_at - HOLD))
    db.commit()
    found = api("GET", "/me/updates", ALICE).get_json()["updates"]
    changes = [change for row in found for change in row["changes"]]
    quiet = {"kind": "canceled", "more": number - 1, "events": True}
    assert changes == [quiet] * told


def test_classes_are_not_canceled_with_their_course(api, hosted, go, db, club):  # noqa: F811
    ids = {"org_id": club["org"], "category_id": club["in"]}
    event_id = hosted(user=BOB, **ids)
    go(ALICE, event_id)
    db.get(Event, event_id).kind = "class"
    db.commit()
    assert api("DELETE", f"/organizations/{club['org']}", BOB).status_code == 204
    assert _calendar(api, ALICE) == []


def test_an_event_that_its_source_takes_down(api, hosted, go, db):  # noqa: F811
    event_id = hosted(user=BOB)
    go(ALICE, event_id)
    event = db.get(Event, event_id)
    event.source_url, event.user_edited = "https://club.test/1", None
    db.commit()
    sync(db, None, [], Event.source_url == "https://club.test/1", (), whole=True)
    db.commit()
    assert len(_calendar(api, ALICE)) == 1


@pytest.mark.parametrize(
    "was_its, someone_goes, days_later, count",
    [
        (True, False, 0, 0),
        (True, False, 1, 1),
        (False, True, 0, 0),
        # They typed it here before they linked the calendar.
        (False, False, 0, 1),
    ],
)
def test_a_linked_calendar_does_not_bring_back_what_its_host_deleted(
    api,  # noqa: F811
    hosted,  # noqa: F811
    go,  # noqa: F811
    db,
    club,
    was_its,
    someone_goes,
    days_later,
    count,
):
    """Until it says something new about it. It has it twice."""
    ids = {"org_id": club["org"], "category_id": club["in"]}
    event = db.get(Event, hosted(user=BOB, **ids))
    names = ("title", "location", "start_datetime", "end_datetime", "event_timezone")
    fields = {name: getattr(event, name) for name in (*names, "semester")} | ids
    fields |= {"calendar_source_id": club["source"], "ical_uid": "1"}
    fields |= {"is_all_day": False}
    if was_its:
        event.calendar_source_id, event.ical_uid = club["source"], "1"
        event.user_edited = None
    if someone_goes:
        go(ALICE, event.id)
    db.commit()
    assert api("DELETE", f"/events/{event.id}", BOB).status_code == 204

    for name in ("start_datetime", "end_datetime"):
        fields[name] += timedelta(days=days_later)
    is_its = Event.calendar_source_id == club["source"]
    for _ in range(2):
        twice = [Listing({**fields, "ical_uid": uid}) for uid in "12"]
        sync(db, None, twice, is_its, (lambda event: event.ical_uid,), whole=True)
        db.commit()
        assert db.query(Event).count() == count
