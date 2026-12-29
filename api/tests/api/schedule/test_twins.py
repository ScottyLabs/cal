"""An event that a club holds here, and that TartanConnect or the calendar that it linked has too."""

# ruff: noqa: F401, F811

from datetime import datetime, timedelta

import pytest

from app.models.models import (
    AgentRun,
    CalendarSource,
    Cancellation,
    Event,
    Update,
)
from app.services import ical
from app.utils.date import DEFAULT_TZ
from scraper import tartanconnect

from ...ical.test_reader import calendar
from ...ical.test_reader import event as entry
from ..conftest import ALICE, BOB
from ..test_manage_org import sync
from .test_dates import cancel, change
from .test_hosting import WEEK, api, at, edit, go, host, hosted, page
from .test_signups import SOON, A, B, line, sessions, sign_up, times

URL = "https://tartanconnect.cmu.edu/rsvp_boot?id="


@pytest.fixture
def campus(db, world):
    """TartanConnect lists these again: {number: (title, start)}, each date by itself."""

    def read(events, hours=0):
        posts = [
            tartanconnect.Post(
                str(n),
                title,
                "Org One",
                start,
                start + timedelta(hours=1),
                "See TartanConnect",
                None,
                [],
            )
            for n, (title, start) in events.items()
        ]
        made = datetime.now(DEFAULT_TZ) + timedelta(hours=hours)
        feed = tartanconnect.Feed(posts, {post.url for post in posts}, set(), made)
        run = AgentRun(agent_version="tartanconnect", finished_at=made)
        db.add(run)
        db.flush()
        tartanconnect.save(db, run, ([], feed))
        db.commit()
        db.expire_all()

    return read


@pytest.fixture
def linked(db, world):
    def read(*events):
        source = db.get(CalendarSource, world["cs1"])
        ical.save(db, source, ical.read(calendar(*events)))
        db.commit()
        db.expire_all()

    return read


@pytest.fixture
def held(db, world):
    """Its events, by the site that they are from."""

    def get(*titles):
        found = db.query(Event).filter(Event.title.in_(titles)).order_by(Event.id)
        return {
            "calendar"
            if e.calendar_source_id
            else "site"
            if e.source_url
            else "here": e
            for e in found.populate_existing()
        }

    return get


MEETINGS = {n: ("Origami Club: GBM", at(SOON + n * WEEK)) for n in range(4)}


@pytest.mark.parametrize("is_first", [True, False])
@pytest.mark.parametrize("where", ["here", "calendar"])
def test_what_the_club_has_itself_is_there_once(
    hosted, linked, campus, held, sessions, go, page, db, world, where, is_first
):
    def add():
        if where == "calendar":
            return linked(entry("gbm", at(SOON), "RRULE:FREQ=WEEKLY;COUNT=6"))
        hosted(title="GBM", org_id=world["org1"], weekly=True)

    if is_first:
        add()
    campus(MEETINGS)
    if not is_first:
        third = db.query(Event).filter_by(source_url=f"{URL}2").one()
        go(ALICE, third.id, SOON + 2 * WEEK)
        add()
    # Again, also once the club took the first one down there.
    other = {9: ("Paper cranes", at(SOON, 12))}
    for listed in (MEETINGS, {n: MEETINGS[n] for n in (1, 2, 3)}, {}):
        campus(listed | other, hours=5 - len(listed))
        events = held("GBM", MEETINGS[0][0])
        assert list(events) == [where]
        n = min(listed, default=None)
        assert events[where].also_at == (None if n is None else f"{URL}{n}")
    assert page(events[where].id)["also_at"] is None
    if not is_first:
        going = {
            day for day, (yes, _) in sessions(events[where].id, ALICE).items() if yes
        }
        assert going == {(SOON + 2 * WEEK).isoformat()}
    assert db.query(Cancellation).count() == db.query(Update).count() == 0


def test_what_is_here_comes_before_a_linked_calendar(
    hosted, linked, held, world, go, line, sign_up
):
    weekly = entry("x", at(SOON), "RRULE:FREQ=WEEKLY", title="Board games night")
    linked(weekly)
    go(ALICE, held("Board games night")["calendar"].id)
    hosted(org_id=world["org1"], weekly=True)
    linked(weekly)
    assert list(held("Board games", "Board games night")) == ["here"]


# TartanConnect can have it at another time first.
@pytest.mark.parametrize("before", [at(SOON), at(SOON, 12)])
def test_who_goes_is_not_signed_up_by_that(
    before, hosted, campus, held, db, go, line, world, api
):
    """The host would see their names."""
    campus({1: ("Board games", before)})
    go(A, held("Board games")["site"].id)
    event_id = hosted(org_id=world["org1"], guest_list=True, spots=5)
    campus({1: ("Board games", at(SOON))})
    twin = held("Board games")["site"]
    assert line(event_id) == ([], [])
    assert not twin.is_listed
    path = f"/calendar?start={SOON}&end={SOON + timedelta(days=1)}"
    for user, there in ((A, {event_id, twin.id}), (B, {event_id})):
        assert {s["event_id"] for s in api("GET", path, user).json} == there


@pytest.mark.parametrize(
    "title, days, org",
    [
        ("Dance practice", 0, "org1"),
        ("Board games", 1, "org1"),
        ("Board games", 0, "org2"),
    ],
)
def test_another_event_stays(hosted, campus, held, db, world, title, days, org):
    campus({1: ("Board games", at(SOON))})
    db.get(Event, held("Board games")["site"].id).org_id = world[org]
    db.commit()
    hosted(title=title, org_id=world["org1"], start=at(SOON + timedelta(days=days)))
    assert list(held(title, "Board games")) == ["site", "here"]


def test_an_event_that_moves_to_the_time_of_its_twin(hosted, campus, held, edit, world):
    campus({1: ("Board games", at(SOON))})
    event_id = hosted(org_id=world["org1"], start=at(SOON, 12))
    edit(event_id, **times(at(SOON)))
    assert list(held("Board games")) == ["here"]


def test_a_calendar_has_to_be_empty_twice(sync, db, world, go):
    full = calendar(*(entry(uid, at(SOON + n * WEEK)) for n, uid in enumerate("abc")))
    one = calendar(entry("a", at(SOON)))

    def left(text):
        sync(200, text)
        db.expire_all()
        source = db.get(CalendarSource, world["cs1"])
        return source.last_sync_status, len(source.events)

    assert left(full) == ("ok", 3)
    assert left(calendar()) == ("error", 3)
    assert left(full) == ("ok", 3)
    assert left(one) == ("error", 3)
    assert left(one) == ("ok", 1)
