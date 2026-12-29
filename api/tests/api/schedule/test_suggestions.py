"""Which events are chosen for someone, and why."""

# ruff: noqa: F401, F811

from datetime import timedelta

import pytest

from app.models.models import EventHost, UserSavedEvent

from ..conftest import ALICE
from .test_hosting import TODAY, api, at, go, student

SOON = TODAY + timedelta(days=2)
OPEN = "Open to everyone."


@pytest.fixture
def held(db, org_factory, event_factory, occurrence_factory):
    """An event of a club that anyone would want to go to."""
    hosts = {}

    def create(title="Game night", host="Chess", tags=(), start=None, **fields):
        if host not in hosts:
            hosts[host] = org_factory(name=host, type="CLUB", tags=list(tags))
        start = start or at(SOON, 19)
        event = event_factory(
            org=hosts[host],
            title=title,
            start_datetime=start,
            end_datetime=start + timedelta(hours=1),
            **{"location": "DH 1212", "audience": OPEN, "topics": ["Social"], **fields},
        )
        occurrence_factory(event.id, start)
        db.commit()
        return event

    return create


@pytest.fixture
def follow(api):
    def put(org_id, user=ALICE):
        schedule = api("GET", "/schedule", user).json["schedule_id"]
        path = f"/schedules/{schedule}/organizations/{org_id}"
        assert api("PUT", path, user).status_code == 204

    return put


@pytest.fixture
def suggested(api):
    """[(title, reason)], the best first."""

    def get(user=ALICE):
        response = api("GET", "/calendar/suggested", user)
        assert response.status_code == 200
        return [(event["title"], event["reason"]) for event in response.json]

    return get


@pytest.mark.parametrize(
    "fields",
    [
        {"location": "See TartanConnect"},
        {"location": "In-Person Location To Be Determined"},
        {"title": "Team registration"},
        {"audience": "Members only."},
        {"description": "$5 at the door"},
        {"audience": "Open to graduate students. No membership required."},
        {"audience": None},
        {"tags": ["Religious/Spiritual"]},
        {"start": at(TODAY + timedelta(days=20))},
    ],
)
def test_what_is_not_for_just_anyone(alice, held, suggested, fields):
    held()
    assert suggested() == [("Game night", "Open to everyone")]
    held(**{"title": "Other", "host": "Other", **fields})
    assert suggested() == [("Game night", "Open to everyone")]


def test_only_when_they_are_free(alice, held, go, suggested):
    busy = held("Dinner", host="Cooks", start=at(SOON, 18), audience=None)
    held(start=at(SOON, 18, 30))
    held("Trivia", host="Quiz", start=at(SOON, 19))
    # Someone who goes to one of a host has something from it.
    held("Dessert", host="Cooks", start=at(SOON, 21))
    go(ALICE, busy.id)
    assert suggested() == [("Trivia", "Open to everyone")]


def test_one_of_a_host_and_never_two_at_once(alice, held, suggested):
    held(start=at(SOON, 19))
    held("Tournament", start=at(SOON, 12))
    held("Trivia", host="Quiz", start=at(SOON, 12, 30))
    assert [title for title, _ in suggested()] == ["Tournament"]


def test_the_reason_is_what_they_have_in_common(alice, held, follow, go, suggested):
    chess = held(tags=["Gaming"])
    held("Cards", host="Bridge", tags=["Gaming"], start=at(SOON, 12), audience=None)
    follow(chess.org_id)
    assert suggested() == [
        ("Game night", "You follow Chess"),
        ("Cards", "Similar to Chess"),
    ]


def test_a_club_about_everything_is_like_nothing(held, follow, suggested):
    every = held(tags=["Gaming", "Technology", "Dance-focused", "Music-focused"])
    held("Cards", host="Bridge", tags=["Gaming"], start=at(SOON, 12), audience=None)
    follow(every.org_id)
    assert suggested() == [("Game night", "You follow Chess")]


def test_a_second_host_is_a_reason_too(db, alice, held, follow, org_factory, suggested):
    event = held(audience=None)
    origami = org_factory(name="Origami", type="CLUB")
    db.add(EventHost(event_id=event.id, org_id=origami.id, agreed=True))
    db.commit()
    assert suggested() == []
    follow(origami.id)
    assert suggested() == [("Game night", "You follow Origami")]


def test_where_someone_was_before(db, alice, held, go, suggested):
    held()
    last = held("Finals", start=at(TODAY - timedelta(days=5)))
    assert suggested() == [("Game night", "Open to everyone")]
    # Whoever says so only today was not there.
    go(ALICE, last.id)
    assert suggested() == [("Game night", "Open to everyone")]
    db.query(UserSavedEvent).update({"saved_at": at(TODAY - timedelta(days=6))})
    db.commit()
    assert suggested() == [("Game night", "You've been to Chess before")]


def test_how_many_go_and_never_who(db, api, alice, held, go):
    event = held()
    for n in range(3):
        [one] = api("GET", "/calendar/suggested", ALICE).json
        assert one["reason"] == "Open to everyone"
        go(student(n), event.id)
    response = api("GET", "/calendar/suggested", ALICE)
    assert response.json[0]["reason"] == "3 people are going"
    assert "student" not in response.text


@pytest.mark.parametrize("chosen, is_there", [("W", False), ("A", True)])
def test_nothing_in_pittsburgh_for_someone_in_doha(
    held, suggested, schedule, add_course, choose, chosen, is_there
):
    held()
    course = add_course("A", ("W", "Doha, Qatar"))
    choose(schedule(course), course, chosen)

    assert bool(suggested()) == is_there
