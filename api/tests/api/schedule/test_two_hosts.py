"""An event that two hosts hold together."""

# ruff: noqa: F401, F811

from datetime import timedelta

import pytest

from app.models.models import Admin, Event, EventHost, Organization, User

from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN
from .test_hosting import TODAY, WEEK, api, at, edit, go, host, hosted, page, student
from .test_signups import line, sessions

DAY = TODAY + timedelta(days=1)


@pytest.fixture
def clubs(db, world):
    """Bob runs the first club and Alice the second. Carol only has a part of the second one."""
    db.query(Admin).filter_by(user_id=world["carol"]).delete()
    for user, category in (("alice", None), ("carol", world["cat2"])):
        db.add(
            Admin(
                user_id=world[user],
                org_id=world["org2"],
                role="manager",
                category_id=category,
            )
        )
    for org in ("org1", "org2"):
        db.get(Organization, world[org]).type = "CLUB"
    db.commit()
    return world["org1"], world["org2"]


@pytest.fixture
def together(api, hosted, clubs):
    """An event of the first club that the second one is asked to hold too."""

    def create(agreed=True, **fields):
        event_id = hosted(org_id=clubs[0], title="Gala", **fields)
        asked = api("PUT", f"/events/{event_id}/host", BOB, org_id=clubs[1])
        assert asked.status_code == 204
        if agreed:
            answer = api("POST", f"/events/{event_id}/host", ALICE)
            assert answer.status_code == 204
        return event_id

    return create


def test_it_is_held_by_both_only_once_the_second_agrees(
    api, together, page, clubs, edit
):
    event_id = together(agreed=False)
    host = f"/events/{event_id}/host"
    assert page(event_id)["cohost"] is page(event_id, user=CAROL)["asked"] is None
    assert edit(event_id, ALICE, title="Ball").status_code == 403
    assert page(event_id, user=BOB)["asked"]["can_answer"] is False
    assert page(event_id, user=ALICE)["asked"]["can_answer"] is True
    [asked] = api("GET", "/me/host-requests", ALICE).json
    assert (asked["event_id"], asked["org_id"]) == (event_id, clubs[1])
    # Neither the first host nor someone with a part of the second can answer for it.
    assert api("POST", host, BOB).status_code == 403
    assert api("POST", host, CAROL).status_code == 403

    assert api("POST", host, ALICE).status_code == 204
    assert page(event_id)["cohost"]["id"] == clubs[1]
    assert edit(event_id, ALICE, title="Ball").status_code == 200
    assert edit(event_id, CAROL, title="Dance").status_code == 403
    assert api("GET", "/me/host-requests", ALICE).json == []

    # Only the first host chooses who holds it, and the second can leave.
    assert api("PUT", host, ALICE, org_id=clubs[1]).status_code == 403
    assert edit(event_id, ALICE, org_id=clubs[1]).status_code == 403
    assert edit(event_id, ALICE, org_id=None).status_code == 403
    assert api("DELETE", host, CAROL).status_code == 403
    assert api("DELETE", host, ALICE).status_code == 204
    assert edit(event_id, ALICE, title="Ball").status_code == 403


def test_someone_who_runs_both_need_not_ask(api, hosted, page, clubs, db, world):
    db.add(Admin(user_id=world["bob"], org_id=clubs[1], role="manager"))
    db.commit()
    event_id = hosted(org_id=clubs[0])
    api("PUT", f"/events/{event_id}/host", BOB, org_id=clubs[1])
    assert page(event_id)["cohost"]["id"] == clubs[1]


def test_a_person_answers_for_themselves(api, hosted, page, clubs, db):
    """Not even a site admin can put their name on an event."""
    event_id = hosted(org_id=clubs[0])
    host = f"/events/{event_id}/host"
    newcomer = {"sub": "sub-n", "email": "newcomer@andrew.cmu.edu"}
    asked = api("PUT", host, SITE_ADMIN, andrew_id="newcomer")
    assert asked.status_code == 204
    assert api("POST", host, SITE_ADMIN).status_code == 403
    # Until they agree, there is only what was typed, and it does not say whether they have an account.
    typed = {"id": None, "name": "newcomer", "andrew_id": "newcomer"}
    first = api("GET", f"/events/{event_id}", BOB).json["cohost"]
    assert typed.items() <= first.items()
    assert db.query(User).filter_by(email=newcomer["email"]).count() == 0
    assert db.query(Organization).filter_by(type="PERSON").count() == 0
    [request] = api("GET", "/me/host-requests", newcomer).json
    assert request["is_you"]
    [update] = api("GET", "/me/updates", newcomer).json["updates"]
    assert [change["kind"] for change in update["changes"]] == ["host"]
    assert api("POST", host, newcomer).status_code == 204
    assert page(event_id)["cohost"]["kind"] == "person"
    you = page(event_id, user=newcomer)["you"]
    assert (you["hosting"], you["going"]) == (True, True)


def test_everything_that_lists_events_by_host_has_it_for_both(
    api, together, clubs, db, world
):
    event_id = together()
    days = f"start={TODAY}&end={TODAY + WEEK}"

    def lists(user=None):
        summary = api("GET", f"/organizations/{clubs[1]}/summary", user).json
        directory = {club["id"]: club["next"] for club in api("GET", "/clubs").json}
        name = db.get(Organization, clubs[1]).name
        return {
            "page": event_id in [s["event_id"] for s in summary["upcoming"]],
            "directory": bool(directory[clubs[1]]),
            "search": event_id
            in [
                e["id"]
                for e in api("GET", "/search").json["events"]
                if name in (e["cohost"] or {}).get("name", "")
            ],
        }

    everywhere = {"page": True, "directory": True, "search": True}
    assert lists() == everywhere
    for path, user in (("/calendar/campus", None), ("/calendar", CAROL)):
        [session] = [
            session
            for session in api("GET", f"{path}?{days}", user).json
            if session["event_id"] == event_id
        ]
        assert (session["host_id"], session["cohost"]["id"]) == clubs

    # Held by a course or a person first, a club still brings it to everyone.
    for kind in ("COURSE", "PERSON"):
        db.get(Organization, clubs[0]).type = kind
        db.commit()
        for path, user in (("/calendar/campus", None), ("/calendar", CAROL)):
            events = [s["event_id"] for s in api("GET", f"{path}?{days}", user).json]
            assert event_id in events, (kind, path)
        assert event_id in [e["id"] for e in api("GET", "/events/next").json], kind

    api("DELETE", f"/events/{event_id}/host", ALICE)
    assert lists() == dict.fromkeys(everywhere, False)


def test_both_see_who_signed_up_and_later_dates_keep_both(api, together, go, page):
    event_id = together(weekly=True, guest_list=True, is_listed=False)
    key = page(event_id, user=BOB)["key"]
    go(CAROL, event_id, key=key, guest_list=True)
    for user in (ALICE, BOB):
        guests = api("GET", f"/events/{event_id}/guests", user).json["guests"]
        assert len(guests) == 1
    assert api("GET", f"/events/{event_id}/guests", CAROL).status_code == 403
    days = f"start={TODAY}&end={TODAY + WEEK}"
    found = api("GET", f"/calendar?{days}", ALICE).json
    assert event_id in [session["event_id"] for session in found]

    later = api(
        "PATCH",
        f"/events/{event_id}",
        ALICE,
        location="Porter Hall 100",
        dates={"from": (DAY + WEEK).isoformat(), "only": False},
    ).json["id"]
    assert later != event_id
    both = [page(id_, user=CAROL) for id_ in (later, event_id)]
    assert both[0]["cohost"] == both[1]["cohost"]
    # With one link for all of it.
    assert both[0]["key"] == both[1]["key"] == key


def test_a_person_has_a_page_only_with_a_listed_event(api, hosted, page, edit):
    """Or counting through the numbers would give the name of everyone who ever hosted."""
    event_id = hosted(user=BOB, is_listed=False)
    path = f"/organizations/{page(event_id, user=BOB)['host']['id']}/summary"
    assert api("GET", path, BOB).status_code == 200
    assert api("GET", path).status_code == api("GET", path, ALICE).status_code == 404
    edit(event_id, is_listed=True)
    assert api("GET", path).status_code == 200
    api("DELETE", f"/events/{event_id}", BOB)
    assert api("GET", path).status_code == 404


@pytest.mark.parametrize(
    ("answer", "is_person"), [("POST", False), ("POST", True), ("DELETE", False)]
)
def test_one_answer_is_for_the_later_dates_too(api, together, page, answer, is_person):
    event_id = together(agreed=answer == "DELETE", weekly=True)
    if is_person:
        api("PUT", f"/events/{event_id}/host", BOB, andrew_id="alice")
    later = api(
        "PATCH",
        f"/events/{event_id}",
        BOB,
        title="Ball",
        dates={"from": (DAY + WEEK).isoformat(), "only": False},
    ).json["id"]
    asked = [row["title"] for row in api("GET", "/me/updates", ALICE).json["updates"]]
    assert asked == (["Gala", "Ball"] if answer == "POST" else [])
    assert api(answer, f"/events/{event_id}/host", ALICE).status_code == 204
    is_held = [page(id_)["cohost"] is not None for id_ in (event_id, later)]
    assert is_held == [answer == "POST"] * 2
    assert api("GET", "/me/updates", ALICE).json["updates"] == []


def test_the_first_host_hears_the_answer(api, together, page, clubs):
    event_id = together(agreed=False)

    def answer(method, user=ALICE):
        api(method, f"/events/{event_id}/host", user)
        rows = api("GET", "/me/updates", BOB).json["updates"]
        return [change["answer"] for row in rows for change in row["changes"]]

    assert answer("POST") == ["yes"]
    assert page(event_id, user=ALICE)["is_cohost"]
    assert not page(event_id, user=BOB)["is_cohost"]
    # Only the last word counts.
    assert answer("DELETE") == ["left"]
    # Whoever takes it back knows that.
    api("PUT", f"/events/{event_id}/host", BOB, org_id=clubs[1])
    assert answer("DELETE", BOB) == ["left"]


def test_who_holds_it_is_not_its_guest(
    api, together, go, page, clubs, db, world, edit, sessions, line
):
    db.add(Admin(user_id=world["carol"], org_id=clubs[0], role="manager"))
    db.commit()
    event_id = together(guest_list=True, spots=1)
    yes, no = {DAY.isoformat(): (True, False)}, {DAY.isoformat(): (False, False)}
    # Those who put it on go. Another one who runs the club decides, and is told nothing of a list.
    assert sessions(event_id, BOB) == sessions(event_id, ALICE) == yes
    assert sessions(event_id, CAROL) == no
    assert go(CAROL, event_id).status_code == 204
    assert sessions(event_id, CAROL) == yes

    for n in range(2):
        assert go(student(n), event_id, guest_list=True).status_code == 204
    assert line(event_id) == ([0], [1])
    shown = page(event_id, user=CAROL)
    assert (shown["taken"], shown["waiting"]) == (1, 1)
    assert shown["you"]["hosting"] and shown["you"]["waiting"] is None

    go(BOB, event_id, going=False)
    assert sessions(event_id, BOB) == no
    go(BOB, event_id)
    # Whoever cancels it knows that. The others see it as canceled.
    api("DELETE", f"/events/{event_id}", BOB)
    days = f"start={TODAY}&end={TODAY + WEEK}"
    left = {
        user["sub"]: [
            session["event_id"] == event_id and session["canceled"]
            for session in api("GET", f"/calendar?{days}", user).json
            if session.get("canceled")
        ]
        for user in (BOB, ALICE, CAROL)
    }
    assert left == {"sub-bob": [], "sub-alice": [True], "sub-carol": [True]}


def test_whoever_first_runs_a_club_hears_what_it_was_asked(
    api, together, page, clubs, db, world
):
    db.query(Admin).filter_by(org_id=clubs[1]).delete()
    db.commit()
    event_id = together(agreed=False)
    assert page(event_id, user=BOB)["asked"]["is_managed"] is False
    [asked] = api("GET", "/me/host-requests", SITE_ADMIN).json
    assert asked["asked"] == db.get(Organization, clubs[1]).name

    claim = api("POST", "/claims", CAROL, org_id=clubs[1], note="President").json
    api("POST", f"/claims/{claim['id']}", SITE_ADMIN, approve=True)

    [invite] = [
        update
        for update in api("GET", "/me/updates", CAROL).json["updates"]
        if update["date"]
    ]
    assert [change["kind"] for change in invite["changes"]] == ["host"]
    assert invite["date"]["event_id"] == event_id
    assert page(event_id, user=BOB)["asked"]["is_managed"] is True
