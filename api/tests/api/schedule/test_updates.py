"""What the app shows above the day, without any email."""

# ruff: noqa: F401, F811

from datetime import datetime, timedelta

import pytest
from sqlalchemy import update

from app.api.updates import is_news
from app.models.models import Admin, Claim, Email, Event, Update, User
from app.services.email import send_due
from app.services.event_emails import mail_updates
from app.services.updates import HOLD
from app.utils.date import DEFAULT_TZ

from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN
from .test_hosting import TODAY, WEEK, api, at, edit, go, host, hosted
from .test_signups import SOON, A, B, C, sign_up, times


@pytest.fixture
def later(db):
    """After the time in which a host can take something back."""

    def run():
        db.execute(update(Update).values(ready_at=Update.ready_at - HOLD))
        db.commit()

    return run


@pytest.fixture
def look(api):
    """The answer for someone who opens the app."""

    def get(user):
        response = api("GET", "/me/updates", user)
        assert response.status_code == 200, response.get_json()
        return response.json

    return get


@pytest.fixture
def kinds(look):
    def get(user):
        return [
            [change["kind"] for change in row["changes"]]
            for row in look(user)["updates"]
        ]

    return get


@pytest.fixture
def see(api):
    def post(user, answer):
        ids = [id_ for row in answer["updates"] for id_ in row["ids"]]
        response = api("POST", "/me/updates/seen", user, ids=ids, at=answer["at"])
        assert response.status_code == 204, response.get_json()

    return post


def time(moment):
    return f"{datetime.fromisoformat(moment).astimezone(DEFAULT_TZ):%H:%M}"


def test_a_move_is_shown_once_it_can_no_longer_be_taken_back(
    hosted, go, edit, look, kinds, later
):
    event_id = hosted()
    for user in (A, B, BOB):
        go(user, event_id)
    edit(event_id, **times(at(SOON, 20)), message="The kitchen is busy")
    assert kinds(A) == []
    later()
    edit(event_id, **times(at(SOON, 21)))
    later()
    go(B, event_id, going=False)
    [row] = look(A)["updates"]
    [change] = row["changes"]
    assert (row["title"], row["date"]["event_id"]) == ("Board games", event_id)
    assert (time(change["was"]), time(row["date"]["start"])) == ("18:00", "21:00")
    assert change["quote"] == "The kitchen is busy"
    # Neither whoever did it, nor whoever left.
    assert kinds(BOB) == kinds(B) == []

    edit(event_id, **times(at(SOON)))
    later()
    assert kinds(A) == []


def test_all_that_changed_about_a_date_is_one_row(
    api, hosted, sign_up, go, edit, kinds, later
):
    event_id = hosted(guest_list=True, spots=1, weekly=True)
    other = SOON + WEEK
    for day in (SOON, other):
        sign_up(event_id, A, B, C, day=day)
        go(A, event_id, day, going=False)
    message = {"day": other.isoformat(), "message": "Bring a mug"}
    api("POST", f"/events/{event_id}/guests/message", BOB, **message)
    # From there on it is another series, and what they were told goes with it.
    dates = {"from": other.isoformat(), "only": False}
    rest = edit(event_id, dates=dates, location="Wean 5").json["id"]
    path = f"/events/{rest}/page?day={other}"
    sent = [api("GET", path, who).json["messages"] for who in (B, BOB, C)]
    assert [len(messages) for messages in sent] == [1, 1, 0]
    assert sent[0][0]["text"] == "Bring a mug"
    later()
    assert kinds(B) == [["in"], ["in", "message", "moved"]]
    assert kinds(C) == [["moved"]]

    dates = {"from": SOON.isoformat(), "only": True}
    api("DELETE", f"/events/{event_id}", BOB, dates=dates)
    later()
    assert kinds(B)[0] == ["canceled"]


def test_a_spot_that_is_lost_again_before_they_heard_is_nothing(
    hosted, sign_up, edit, look, kinds, see
):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B)
    edit(event_id, spots=2)
    edit(event_id, spots=1)
    assert kinds(B) == []
    edit(event_id, spots=2)
    see(B, look(B))
    edit(event_id, spots=1)
    assert kinds(B) == [["waiting"]]


def test_a_spot_is_told_for_every_date_that_someone_signed_up_for(
    hosted, sign_up, edit, look
):
    event_id = hosted(guest_list=True, spots=2, weekly=True)
    days = [SOON + WEEK, SOON + 3 * WEEK]
    for day in days:
        sign_up(event_id, A, B, day=day)
    edit(event_id, spots=1)
    assert [row["date"]["day"] for row in look(B)["updates"]] == [
        day.isoformat() for day in days
    ]


@pytest.fixture
def next_day(db):
    """What was seen is from the day before."""

    def run():
        before = Update.seen_at - timedelta(days=1)
        db.execute(update(Update).values(seen_at=before))
        db.commit()

    return run


def test_what_was_seen_is_gone_the_next_day(
    hosted, go, edit, look, kinds, see, later, next_day
):
    event_id = hosted()
    go(A, event_id)
    edit(event_id, **times(at(SOON, 20)))
    later()
    first = look(A)
    see(B, first)
    assert kinds(A) == [["moved"]]

    # It changed once more after it was loaded, so that is not what they saw.
    edit(event_id, **times(at(SOON, 21)))
    see(A, first)
    later()
    second = look(A)
    [change] = second["updates"][0]["changes"]
    assert time(change["was"]) == "18:00"

    see(A, second)
    assert kinds(A) == [["moved"]]
    next_day()
    assert kinds(A) == []
    # The next one starts from what they saw.
    edit(event_id, **times(at(SOON, 22)))
    later()
    [change] = look(A)["updates"][0]["changes"]
    assert time(change["was"]) == "21:00"


@pytest.mark.parametrize(
    "seen, on, stays",
    [
        (None, 9, True),
        # In days from today.
        (0, None, True),
        (-1, None, False),
        (-1, 0, True),
        (-1, 1, False),
        # What was gone does not come back when it is near.
        (-5, 0, False),
    ],
)
def test_what_is_soon_stays_until_then(seen, on, stays):
    def day(number):
        return None if number is None else at(TODAY + timedelta(days=number))

    assert is_news(day(seen), day(on), TODAY) is stays


def test_a_request_stays_until_anyone_answers_it(
    db, api, world, hosted, look, kinds, see
):
    db.add(Admin(user_id=world["carol"], org_id=world["org2"], role="admin"))
    db.add(Admin(user_id=world["bob"], org_id=world["org2"], role="admin"))
    db.commit()
    claim = {"org_id": world["org2"], "note": "treasurer"}
    asked = api("POST", "/claims", ALICE, **claim)
    event_id = hosted(user=ALICE)
    api("PUT", f"/events/{event_id}/host", ALICE, org_id=world["org2"])
    see(BOB, look(BOB))
    assert kinds(BOB) == kinds(CAROL) == [["host"], ["claim"]]
    # It is not for them while the club has its own.
    assert kinds(SITE_ADMIN) == []

    api("POST", f"/claims/{asked.json['id']}", BOB, approve=True)
    api("DELETE", f"/events/{event_id}/host", BOB)
    assert kinds(BOB) == kinds(CAROL) == []
    answered, decided = (row["changes"] for row in look(ALICE)["updates"])
    assert (answered[0]["kind"], answered[0]["answer"]) == ("answered", "no")
    assert decided == [{"kind": "decided", "approved": True}]


def test_site_admins_answer_when_nobody_else_can(db, api, world, look, kinds):
    db.get_one(User, world["bob"]).oidc_sub = None
    db.commit()
    asked = [
        api("POST", "/claims", ALICE, note="president", **what).json["id"]
        for what in ({"org_id": world["org1"]}, {"name": "Rowing", "kind": "club"})
    ]
    rows = look(SITE_ADMIN)["updates"]
    assert [row["title"] for row in rows] == ["Org One", "Rowing"]
    assert [row["changes"][0]["claim_id"] for row in rows] == asked
    api("POST", f"/claims/{asked[0]}", SITE_ADMIN, approve=True)
    assert kinds(SITE_ADMIN) == [["claim"]]
    assert look(CAROL)["updates"] == []


def test_a_new_officer_hears_of_it_until_they_are_gone_again(db, api, world, look):
    def said(user):
        return [
            (row["title"], change["kind"], change["role"])
            for row in look(user)["updates"]
            for change in row["changes"]
        ]

    people = f"/organizations/{world['org1']}/people"
    emails = [ALICE["email"], "new1@andrew.cmu.edu"]
    api("POST", people, BOB, emails=emails, role="manager")
    # Also one who only now has an account.
    new = {"sub": "sub-new", "email": "new1@andrew.cmu.edu"}
    assert said(ALICE) == said(new) == [("Org One", "added", "manager")]
    api("PATCH", f"{people}/{world['alice']}", BOB, role="admin")
    assert said(ALICE) == [("Org One", "added", "admin")]
    api("DELETE", f"{people}/{world['alice']}", BOB)
    assert said(ALICE) == []
    assert look(BOB)["updates"] == []


def test_site_admins_hear_of_a_request_that_the_admins_leave_open(
    db, api, world, look, kinds
):
    api("POST", "/claims", ALICE, org_id=world["org1"], note="president")
    assert (kinds(BOB), kinds(SITE_ADMIN)) == ([["claim"]], [])
    db.query(Claim).update({"created_at": Claim.created_at - timedelta(days=15)})
    db.commit()
    assert kinds(BOB) == kinds(SITE_ADMIN) == [["claim"]]


@pytest.mark.parametrize("path", ["", "/calendars/{cs1}"])
def test_people_hear_when_a_club_or_its_calendar_goes(
    db, api, world, hosted, go, look, later, path
):
    event_id = hosted(org_id=world["org1"])
    db.get_one(Event, event_id).calendar_source_id = world["cs1"]
    db.commit()
    go(A, event_id)
    gone = f"/organizations/{world['org1']}{path.format(**world)}"
    assert api("DELETE", gone, BOB).status_code == 204
    later()
    [row] = look(A)["updates"]
    assert (row["title"], row["changes"][0]["kind"]) == ("Board games", "canceled")
    assert (row["host"] is None) == (path == "")


def test_turning_email_on_sends_nothing_from_before(
    db, hosted, go, edit, look, see, later, monkeypatch, tmp_path
):
    event_id = hosted()
    go(A, event_id)
    go(B, event_id)
    edit(event_id, **times(at(SOON, 20)))
    monkeypatch.setenv("EMAIL_DIR", str(tmp_path))
    later()
    mail_updates(db)
    assert db.query(Email).count() == 0

    edit(event_id, **times(at(SOON, 21)))
    later()
    # Whoever saw it in the app needs no email.
    see(A, look(A))
    mail_updates(db)
    send_due(db)
    [email] = db.query(Email)
    assert db.get_one(User, email.user_id).email == B["email"]


def test_guests_hear_of_a_host_that_joins_later(api, hosted, go, look, kinds):
    """They were told who sees their name, and it was not among them."""
    event_id = hosted(guest_list=True, questions=[{"id": "a", "text": "Food?"}])
    go(A, event_id, guest_list=True)
    path = f"/events/{event_id}/host"
    api("PUT", path, BOB, andrew_id="carol")
    assert kinds(A) == []
    api("POST", path, CAROL)
    go(B, event_id, guest_list=True)
    [row] = look(A)["updates"]
    joined = {"kind": "cohost", "by": "Test User", "has_questions": True}
    assert row["changes"] == [joined]
    assert kinds(B) == []
    api("DELETE", path, CAROL)
    assert kinds(A) == []


def test_a_report_reaches_the_hosts_without_who_sent_it(api, hosted, look, db):
    event_id = hosted(weekly=True, is_listed=True)
    report = {
        "message": "It is in DH 1211",
        "page": f"event {event_id}, Origami, 2027-01-14",
    }

    for text in ("It is in DH 1211", "The door is locked"):
        about = {"event_id": event_id, "day": (SOON + WEEK).isoformat()}
        sent = api("POST", "/feedback", A, **{**report, "message": text}, **about)
        assert sent.status_code == 204

    [row] = look(BOB)["updates"]
    assert row["date"]["day"] == (SOON + WEEK).isoformat()
    assert row["changes"] == [
        {"kind": "problem", "quote": "It is in DH 1211"},
        {"kind": "problem", "quote": "The door is locked"},
    ]
    assert A["email"] not in str(look(BOB))
    assert look(A)["updates"] == []


def test_only_site_admins_hear_that_an_event_is_unsafe(api, hosted, look, db):
    event_id = hosted(is_listed=True)
    page = f"event {event_id}, Origami, 2027-01-14"
    before = look(BOB)["updates"], db.query(Email).count()

    def report(message, **kind):
        about = {"event_id": event_id, "page": page, "message": message}
        return api("POST", "/feedback", A, **about, **kind).status_code

    assert report("They threatened me", is_unsafe="yes") == 400
    assert report("They threatened me", is_unsafe=True) == 204
    assert (look(BOB)["updates"], db.query(Email).count()) == before
    assert "waiting" not in look(BOB)
    for path in ("page", "guests", ""):
        assert "threatened" not in api("GET", f"/events/{event_id}/{path}", BOB).text
    assert api("GET", "/feedback", BOB).status_code == 403

    # A tab from before there was a choice.
    assert report("Wrong room") == 204
    assert [row["changes"][0]["kind"] for row in look(BOB)["updates"]] == ["problem"]

    found = api("GET", "/feedback", SITE_ADMIN).json
    assert [(one["message"], one["is_unsafe"]) for one in found] == [
        ("They threatened me", True),
        ("Wrong room", False),
    ]
    seen = look(SITE_ADMIN)
    assert seen["waiting"] == 2
    assert seen["updates"][-1]["changes"] == [
        {"kind": "feedback", "unsafe": 1, "other": 1}
    ]
    for one in found:
        api("POST", f"/feedback/{one['id']}/done", SITE_ADMIN)
    assert (look(SITE_ADMIN)["waiting"], look(SITE_ADMIN)["updates"]) == (0, [])


def test_what_waits_for_site_admins_is_what_their_page_lists(
    api, hosted, look, org_factory, db
):
    clubs = [org_factory(name=name, type="CLUB") for name in ("Origami", "Go")]
    db.commit()
    api("POST", "/claims", A, org_id=clubs[0].id, note="I run it")
    event_id = hosted(is_listed=True)
    assert (
        api("PUT", f"/events/{event_id}/host", BOB, org_id=clubs[1].id).status_code
        < 300
    )
    lists = [
        api("GET", path, SITE_ADMIN).json for path in ("/claims", "/me/host-requests")
    ]
    assert [len(one) for one in lists] == [1, 1]
    assert look(SITE_ADMIN)["waiting"] == 2


def test_nobody_reports_an_event_that_they_cannot_open(api, hosted, look):
    event_id = hosted(is_listed=False)
    report = {"message": "Hello", "page": "/", "event_id": event_id}

    assert api("POST", "/feedback", A, **report).status_code == 404
    assert look(BOB)["updates"] == []
