"""Checking people in at the door."""

# ruff: noqa: F401, F811

from datetime import datetime, timedelta

import pytest

from app.models import check_in
from app.models.models import (
    CheckIn,
    Email,
    Event,
    EventOccurrence,
    GoingDate,
    User,
)
from app.utils.date import DEFAULT_TZ

from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN
from .test_dates import change
from .test_emails import folder, post, read
from .test_hosting import WEEK, api, edit, go, host, hosted, page
from .test_signups import A, B, C, line, sign_up, times

# So that the door is open.
START = datetime.now(DEFAULT_TZ).replace(microsecond=0) + timedelta(hours=1)
TODAY = START.date()
FOOD = {"id": "f", "text": "Food?", "choices": ["Vegan", "None"], "required": True}


@pytest.fixture
def event(hosted):
    def create(**fields):
        return hosted(**{"guest_list": True, "start": START, **fields})

    return create


@pytest.fixture
def door(api):
    def get(event_id, day=TODAY, user=BOB):
        return api("GET", f"/events/{event_id}/door?day={day}", user)

    return get


@pytest.fixture
def scan(api, door):
    """With the code on the screen, or another key."""

    def put(event_id, user, key=None, day=TODAY):
        key = key or door(event_id).json["key"]
        path = f"/events/{event_id}/door"
        return api("POST", path, user, day=day.isoformat(), door=key)

    return put


@pytest.fixture
def here(api):
    """Who is there, by the number of the student, as the host sees it."""

    def get(event_id, day=TODAY):
        found = api("GET", f"/events/{event_id}/guests?day={day}", BOB).json["guests"]
        return [int(guest["email"][7]) for guest in found if guest["here"]]

    return get


@pytest.fixture
def later(monkeypatch):
    """The clock stands at the start of a minute, and then so many seconds after that."""
    now = check_in._now() // 60 * 60
    monkeypatch.setattr(check_in, "_now", lambda: now)

    def wait(seconds):
        monkeypatch.setattr(check_in, "_now", lambda: now + seconds)

    return wait


# --- The code ---


def test_whoever_scans_the_code_is_there(event, sign_up, scan, door, here, page, db):
    event_id = event()
    sign_up(event_id, A, B)
    first = scan(event_id, A).json["here"]
    again = scan(event_id, A).json
    # Whoever is there has no key left to pass on.
    assert first and (again["here"], again["door"]) == (first, None)
    assert here(event_id) == [0]
    assert page(event_id, user=A)["you"]["here"] == first
    assert page(event_id, user=B)["you"]["here"] is None
    screen = door(event_id).json
    assert (screen["here"], screen["signed_up"]) == (1, 2)
    # Anyone can read the screen.
    assert [one["name"] for one in screen["names"]] == ["Test U."]
    assert db.query(CheckIn).one().by_id is None


@pytest.mark.parametrize("seconds, status", [(29, 200), (30, 410), (3600, 410)])
def test_a_photo_of_the_code_is_soon_worth_nothing(
    event, sign_up, scan, door, later, here, seconds, status
):
    event_id = event()
    sign_up(event_id, A)
    key = door(event_id).json["key"]
    later(seconds)
    assert scan(event_id, A, key).status_code == status
    assert here(event_id) == ([0] if status == 200 else [])


def test_a_code_is_for_one_date_of_one_event(event, sign_up, scan, door):
    event_id = event(weekly=True, start=START - WEEK)
    other = event(title="Other")
    sign_up(event_id, A, day=TODAY)
    key = door(event_id).json["key"]
    for wrong in (door(other).json["key"], key[:-2] + "xx", key + "x", "x", 5):
        assert scan(event_id, A, wrong).status_code == 410
    # The link from last week, and a day without one.
    for day in (TODAY - WEEK, TODAY + timedelta(days=1)):
        assert scan(event_id, A, key, day).status_code == 409
    assert door(event_id, TODAY - WEEK).json["key"] is None


def test_someone_has_time_to_sign_in_but_not_for_ever(
    event, sign_up, scan, door, later
):
    event_id = event()
    sign_up(event_id, A)
    key = door(event_id).json["key"]
    answer = scan(event_id, None, key).json
    assert answer["here"] is None
    later(9 * 60)
    # Asking again does not make it last longer.
    assert scan(event_id, None, answer["door"]).json["door"] == answer["door"]
    assert scan(event_id, A, key).status_code == 410
    assert scan(event_id, A, answer["door"]).json["here"]
    later(10 * 60)
    assert scan(event_id, None, answer["door"]).status_code == 410


# --- Without a spot ---


def test_who_did_not_sign_up_does_it_at_the_door(
    event, scan, go, here, api, post, sign_up
):
    """Also after the last day to sign up, and without an email that says so."""
    closes = (START - timedelta(hours=3)).isoformat()
    event_id = event(spots=2, signup_closes=closes)
    answer = scan(event_id, A).json
    assert (answer["here"], answer["is_full"]) == (None, False)
    signed = {"day": TODAY, "guest_list": True}
    assert go(A, event_id, **signed).status_code == 409
    assert go(A, event_id, **signed, door="x").status_code == 409
    assert go(A, event_id, **signed, door=answer["door"]).status_code == 204
    assert here(event_id) == [0]
    assert post() == []


def test_the_questions_come_before_the_door(event, sign_up, scan, go, here, edit, api):
    """Whoever signs up there answers and is checked in at once. Who signed up before there were any is not asked."""
    event_id = event()
    sign_up(event_id, B)
    assert edit(event_id, questions=[FOOD]).status_code == 200
    assert scan(event_id, B).json["here"]

    signed = {"guest_list": True, "door": scan(event_id, A).json["door"]}
    assert go(A, event_id, TODAY, **signed).status_code == 409
    assert here(event_id) == [1]
    assert go(A, event_id, TODAY, **signed, answers={"f": "Vegan"}).status_code == 204
    guests = api("GET", f"/events/{event_id}/guests", BOB).json["guests"]
    assert [(g["answers"], bool(g["here"])) for g in guests] == [
        ([None], True),
        (["Vegan"], True),
    ]


def test_when_it_is_full_a_host_decides(event, sign_up, scan, go, here, api, door):
    event_id = event(spots=1)
    sign_up(event_id, A, B)
    for user in (B, C):
        answer = scan(event_id, user).json
        assert (answer["here"], answer["is_full"]) == (None, True)
    go(C, event_id, TODAY, guest_list=True, door=answer["door"])
    assert here(event_id) == []

    guests = api("GET", f"/events/{event_id}/guests", BOB).json["guests"]
    waits = guests[1]["id"]
    assert api("PUT", f"/events/{event_id}/guests/{waits}/here", BOB).status_code == 204
    assert here(event_id) == [1]
    screen = door(event_id).json
    assert (screen["here"], screen["signed_up"]) == (1, 2)


# --- By hand ---


def test_only_the_hosts_check_in_others_and_see_who_came(
    event, sign_up, api, door, here, world, db
):
    event_id = event(org_id=world["org1"], category_id=world["cat1"])
    sign_up(event_id, A)
    guest = api("GET", f"/events/{event_id}/guests", BOB).json["guests"][0]["id"]
    path = f"/events/{event_id}/guests/{guest}/here"
    for user in (A, ALICE, SITE_ADMIN):
        assert door(event_id, user=user).status_code == 403
        assert api("PUT", path, user).status_code == 403
        assert api("DELETE", path, user).status_code == 403
    assert here(event_id) == []
    assert api("PUT", path, CAROL).status_code == 204
    assert api("PUT", path, BOB).status_code == 204
    assert db.query(CheckIn).one().by_id == world["carol"]
    assert api("DELETE", path, BOB).status_code == 204
    assert here(event_id) == []
    # Not someone who did not sign up.
    path = f"/events/{event_id}/guests/{world['alice']}/here"
    assert api("PUT", path, BOB).status_code == 404


def test_a_host_lets_in_someone_without_a_phone_who_did_not_sign_up(
    event, sign_up, api, door, here, page
):
    event_id = event(spots=1)
    sign_up(event_id, A)

    def let_in(andrew_id, user=BOB, day=TODAY):
        path = f"/events/{event_id}/guests/here?day={day}"
        return api("POST", path, user, andrew_id=andrew_id).status_code

    assert let_in("student2") == 201
    # Also one who never signed in here.
    assert let_in("student9") == let_in("student9") == 201
    assert here(event_id) == [2, 9]
    counts = door(event_id).json
    assert (counts["here"], counts["signed_up"]) == (2, 3)
    assert page(event_id, TODAY)["taken"] == 1
    assert let_in("student3", user=A) == 403
    assert let_in("Dee Osei") == 400


def test_a_typo_at_the_door_leaves_nobody_behind(event, sign_up, api, door, db, world):
    event_id = event(org_id=world["org1"])
    sign_up(event_id, A)
    emails = {email for (email,) in db.query(User.email)}

    def let_in(andrew_id):
        path = f"/events/{event_id}/guests/here?day={TODAY}"
        return api("POST", path, BOB, andrew_id=andrew_id).json

    def undo(who):
        path = f"/events/{event_id}/guests/{who['id']}/here?day={TODAY}"
        assert api("DELETE", path, BOB).status_code == 204

    nobody, officer, known = (let_in(id_) for id_ in ("jdoee", "newone", "student1"))
    assert (nobody["name"], nobody["has_account"]) == ("jdoee", False)
    assert known["has_account"]
    people = f"/organizations/{world['org1']}/people"
    api("POST", people, BOB, emails=["newone@andrew.cmu.edu"])
    # One from long before the door is nobody's typo.
    old = User(email="old@andrew.cmu.edu", created_at=START - WEEK)
    db.add(old)
    db.commit()
    for who in (nobody, officer, known, let_in("old")):
        undo(who)
    assert door(event_id).json["here"] == 0
    left = {email for (email,) in db.query(User.email)} - emails
    assert left == {"newone@andrew.cmu.edu", "old@andrew.cmu.edu"}


def test_nobody_is_there_on_another_day(event, sign_up, api, door):
    event_id = event(start=START + timedelta(days=1))
    sign_up(event_id, A)
    assert door(event_id).json["key"] is None
    guest = api("GET", f"/events/{event_id}/guests", BOB).json["guests"][0]["id"]
    path = f"/events/{event_id}/guests/{guest}/here"
    assert api("PUT", path, BOB).status_code == 409


# --- What becomes of it ---


@pytest.mark.parametrize("only", [True, False])
def test_nobody_was_at_a_date_that_moves_to_a_day_to_come(
    event, sign_up, scan, change, go, here, api, db, only
):
    """By itself or as a series of its own. What they answered goes along, and who was at another date stays."""
    optional = {**FOOD, "required": False}
    event_id = event(weekly=True, start=START - WEEK, questions=[optional])
    before = TODAY - WEEK
    sign_up(event_id, B)
    go(A, event_id, TODAY, guest_list=True, answers={"f": "Vegan"})
    student = db.query(User.id).filter_by(email=B["email"]).scalar()
    db.add(CheckIn(event_id=event_id, day=before, user_id=student))
    db.commit()
    scan(event_id, A)
    moved = START + timedelta(days=1)
    now = change(event_id, TODAY, only, **times(moved)) or event_id
    assert (now != event_id) == (not only)
    assert here(now, moved.date()) == []
    path = f"/events/{now}/guests?day={moved.date()}"
    said = {g["email"]: g["answers"] for g in api("GET", path, BOB).json["guests"]}
    assert said == {A["email"]: ["Vegan"], B["email"]: [None]}
    assert here(now, (TODAY if only else moved.date()) + WEEK) == []
    assert here(event_id, before) == [1]


@pytest.mark.parametrize(
    "by, came",
    [
        (timedelta(days=1), []),
        (WEEK, []),
        # A little later, and a host who corrects the day afterwards.
        (timedelta(minutes=5), [0]),
        (timedelta(days=-1), [0]),
    ],
)
def test_who_came_when_an_event_moves(event, sign_up, scan, edit, here, by, came):
    event_id = event()
    sign_up(event_id, A)
    scan(event_id, A)
    assert edit(event_id, **times(START + by)).status_code == 200
    assert here(event_id, (START + by).date()) == came


def test_its_people_see_how_many_came_to_each_date(
    event, sign_up, page, api, db, world
):
    first = START - 2 * WEEK
    event_id = event(start=first, weekly=True, org_id=world["org1"], title="Chess")
    ended = event(start=first, org_id=world["org1"], title="Opening")
    days = [(first + n * WEEK).date() for n in range(2)]
    # Makes them users.
    sign_up(event_id, A, B, C, day=(first + 3 * WEEK).date())
    ids = [db.query(User.id).filter_by(email=x["email"]).scalar() for x in (A, B, C)]
    for id_, day, people in (
        (event_id, days[0], 2),
        (event_id, days[1], 3),
        (ended, days[0], 2),
    ):
        for user in ids[:people]:
            db.add(GoingDate(event_id=id_, day=day, user_id=user, going=True))
    db.add(CheckIn(event_id=event_id, day=days[0], user_id=ids[0]))
    db.commit()

    def past(user):
        dates = page(event_id, user=user)["past_dates"]
        return [(d["day"], d.get("came"), d.get("going")) for d in dates]

    assert past(BOB) == [
        (days[1].isoformat(), None, 3),
        (days[0].isoformat(), 1, None),
    ]
    assert past(A) == []

    path = f"/organizations/{world['org1']}/summary"
    for user, going in ((BOB, 2), (SITE_ADMIN, None)):
        last = api("GET", path, user).json["past"]
        assert [s["going"] for s in last] == ([going] if going else [])


def test_its_hosts_write_to_who_came_for_two_weeks(event, sign_up, api, db, page):
    event_id = event()
    sign_up(event_id, A, B)
    guests = api("GET", f"/events/{event_id}/guests", BOB).json["guests"]
    api("PUT", f"/events/{event_id}/guests/{guests[0]['id']}/here", BOB)

    def pass_by(**time):
        """The event moves back instead of the clock on."""
        for row in (Event, EventOccurrence):
            db.query(row).update(
                {
                    "start_datetime": row.start_datetime - timedelta(**time),
                    "end_datetime": row.end_datetime - timedelta(**time),
                }
            )
        for row in (CheckIn, GoingDate):
            db.query(row).update({"day": row.day - timedelta(**time)})
        db.commit()

    def write():
        day = (START - timedelta(days=passed)).date().isoformat()
        path = f"/events/{event_id}/guests/message"
        return api("POST", path, BOB, day=day, message="The slides")

    def heard(user):
        rows = api("GET", "/me/updates", user).json["updates"]
        return [change["quote"] for row in rows for change in row["changes"]]

    passed = 3
    pass_by(days=3)
    assert write().json == {"sent": 1}
    assert (heard(A), heard(B)) == (["The slides"], [])
    passed = 17
    pass_by(days=14)
    assert write().status_code == 409


def test_who_came_is_not_forgotten_when_they_leave_the_series(
    event, sign_up, scan, go, here, door
):
    event_id = event(weekly=True, start=START - WEEK)
    sign_up(event_id, A, B)
    scan(event_id, A)
    go(A, event_id, going=False)
    assert here(event_id) == [0]
    screen = door(event_id).json
    assert (screen["here"], screen["signed_up"]) == (1, 2)
    assert here(event_id, TODAY + WEEK) == []


def test_whoever_came_and_left_does_not_wait_for_a_spot(event, sign_up, scan, go, line):
    event_id = event(spots=1)
    sign_up(event_id, A, B)
    scan(event_id, A)
    go(A, event_id, going=False)
    assert line(event_id) == ([1, 0], [])


def test_it_goes_with_the_account_and_the_event(event, sign_up, scan, api, db):
    event_id, other = event(), event(title="Other")
    sign_up(event_id, A, B)
    sign_up(other, B)
    guests = api("GET", f"/events/{event_id}/guests", BOB).json["guests"]
    api("PUT", f"/events/{event_id}/guests/{guests[1]['id']}/here", BOB)
    scan(event_id, A)
    scan(other, B)
    assert db.query(CheckIn).count() == 3
    assert api("DELETE", "/me", A).status_code == 204
    assert {row.user_id for row in db.query(CheckIn)} == {guests[1]["id"]}
    assert api("DELETE", f"/events/{event_id}", BOB).status_code == 204
    assert [row.event_id for row in db.query(CheckIn)] == [other]
