"""What people hear about events and requests, from the change that a person makes to the file that would be sent."""

# ruff: noqa: F401, F811

import email
import email.policy
import os
import re
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from icalendar import Calendar
from sqlalchemy import update

from app.emails.words import building_of, load_buildings
from app.models.models import (
    Admin,
    Category,
    Email,
    Event,
    EventHost,
    Organization,
    Place,
    Update,
    User,
)
from app.services import evening_emails, event_emails
from app.services.email import send_due, to_send
from app.services.evening_emails import tell_about_tomorrow
from app.services.event_emails import mail_updates
from app.services.save_events import Listing, sync
from app.services.updates import HOLD
from app.utils.date import DEFAULT_TZ

from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN
from .test_hosting import TODAY, WEEK, api, at, edit, go, host, hosted, page, student
from .test_signups import SOON, A, B, C, D, line, sign_up, times

INBOX = "team@cal.test"


@pytest.fixture(autouse=True)
def folder(monkeypatch, tmp_path):
    monkeypatch.setenv("EMAIL_DIR", str(tmp_path))
    monkeypatch.setenv("EMAIL_FROM", "events@cal.test")
    monkeypatch.setenv("EMAIL_INBOX", INBOX)
    monkeypatch.setenv("FRONTEND_REDIRECT_URI", "https://cal.test/settings")
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", "https://api.cal.test/api/google/oauth")
    monkeypatch.setattr(evening_emails, "_told", {})
    return tmp_path


@pytest.fixture
def read(folder):
    """The files that were not read yet."""
    seen = set()

    def get():
        new = sorted(
            set(folder.glob("*.eml")) - seen, key=lambda p: int(p.name.split("-")[0])
        )
        seen.update(new)
        messages = [
            email.message_from_bytes(path.read_bytes(), policy=email.policy.default)
            for path in new
        ]
        # Answers go there, and nothing that we send.
        assert INBOX not in [message["To"] for message in messages]
        return messages

    return get


@pytest.fixture
def post(db, read):
    """What the thread does, right now or after the HOLD. Gives the new emails."""

    def run(later=False):
        db.expire_all()
        if later:
            db.execute(update(Update).values(ready_at=Update.ready_at - HOLD))
        mail_updates(db)
        send_due(db)
        db.commit()
        return read()

    return run


def told(messages):
    """[(who, subject)], with the number of a student."""
    return [
        (re.sub(r"^student(\d).*", r"\1", m["To"]), str(m["Subject"])) for m in messages
    ]


def text_of(message):
    return message.get_body(("plain",)).get_content().replace("\r\n", "\n")


def html_of(message):
    return message.get_body(("html",)).get_content()


# --- Signing up ---


def test_a_sign_up_is_confirmed_once(db, hosted, sign_up, post):
    event_id = hosted(guest_list=True)
    sign_up(event_id, A)
    sign_up(event_id, A)

    [message] = post()
    assert told([message]) == [("0", "You're signed up: Board games")]
    assert message["From"] == "CMU Cal <events@cal.test>"
    assert message["Reply-To"] == INBOX
    assert message["List-Unsubscribe"] is None
    assert "The hosts can see your name and email." in text_of(message)
    sign_up(event_id, A)
    assert post() == []

    [row] = db.query(Email)
    assert (row.text, row.html, row.ics, row.next_try) == ("", "", None, None)
    assert row.sent_at


def test_the_file_is_the_same_event_as_in_a_feed(api, client, hosted, sign_up, post):
    event_id = hosted(guest_list=True)
    sign_up(event_id, A)
    [message] = post()

    [file] = message.iter_attachments()
    assert file.get_content_type() == "text/calendar"
    assert file.get_param("method") == "PUBLISH"
    calendar = Calendar.from_ical(file.get_content())
    assert calendar["method"] == "PUBLISH"
    schedule = api("GET", "/schedule", A).json["schedule_id"]
    token = api("POST", f"/schedules/{schedule}/feed", A).json["token"]
    feed = Calendar.from_ical(client.get(f"/api/feeds/{token}.ics").data)
    [ours], [theirs] = calendar.walk("VEVENT"), feed.walk("VEVENT")
    assert ours["uid"] == theirs["uid"]


def test_only_a_guest_list_sends_a_confirmation(hosted, go, post):
    go(A, hosted())
    assert post() == []


def test_a_whole_series_is_confirmed_with_all_its_dates(hosted, sign_up, post):
    event_id = hosted(guest_list=True, weekly=True)
    sign_up(event_id, A)
    [message] = post()
    [file] = message.iter_attachments()
    assert len(Calendar.from_ical(file.get_content()).walk("VEVENT")) == 6
    assert "Every week" in text_of(message)

    sign_up(event_id, B, day=SOON)
    [message] = post()
    [file] = message.iter_attachments()
    assert len(Calendar.from_ical(file.get_content()).walk("VEVENT")) == 1


def test_whoever_leaves_before_it_is_sent_gets_nothing(hosted, sign_up, go, post):
    event_id = hosted(guest_list=True)
    sign_up(event_id, A)
    go(A, event_id, going=False)
    assert post() == []
    # Coming back is another sign-up.
    sign_up(event_id, A)
    assert told(post()) == [("0", "You're signed up: Board games")]


def test_a_failed_change_leaves_no_email(db, hosted, sign_up, api, post):
    event_id = hosted(guest_list=True)
    change = {"event_id": event_id, "going": True, "guest_list": True}
    bad = {"event_id": 0, "going": True}
    api("GET", "/schedule", A)
    response = api("PUT", "/calendar/going", A, changes=[change, bad])
    assert response.status_code == 404
    assert post() == []


# --- The waitlist ---


def test_someone_leaves_and_the_next_one_is_in(hosted, sign_up, go, post):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B, C)
    messages = post()
    assert told(messages) == [
        ("0", "You're signed up: Board games"),
        ("1", "You're on the waitlist: Board games"),
        ("2", "You're on the waitlist: Board games"),
    ]
    assert "number 2 in line" in text_of(messages[2])
    assert not list(messages[2].iter_attachments())

    go(A, event_id, going=False)
    [message] = post()
    assert told([message]) == [("1", "You're in: Board games")]
    assert list(message.iter_attachments())
    assert post() == []


def test_more_spots_and_fewer(hosted, sign_up, edit, post):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B, C)
    post()
    edit(event_id, spots=2)
    assert told(post()) == [("1", "You're in: Board games")]
    edit(event_id, spots=1)
    [message] = post()
    assert told([message]) == [("1", "You're on the waitlist: Board games")]
    assert "The number of spots was reduced." in text_of(message)
    # Without a limit nobody waits.
    edit(event_id, spots=None)
    assert told(post()) == [
        ("1", "You're in: Board games"),
        ("2", "You're in: Board games"),
    ]


def test_each_date_of_a_series_has_its_own_line(hosted, sign_up, go, post):
    event_id = hosted(guest_list=True, spots=1, weekly=True)
    sign_up(event_id, A, B, day=SOON)
    sign_up(event_id, B, A, day=SOON + WEEK)
    assert len(post()) == 4
    go(B, event_id, SOON + WEEK, going=False)
    [message] = post()
    assert told([message]) == [("0", "You're in: Board games")]
    later = SOON + WEEK
    assert f"{later:%A, %B} {later.day}" in text_of(message)


def test_spots_for_people_who_go_every_week(hosted, sign_up, edit, post):
    event_id = hosted(guest_list=True, weekly=True)
    sign_up(event_id, A, B)
    post()
    edit(event_id, spots=1)
    # Of the next date, not of all six.
    assert told(post()) == [("1", "You're on the waitlist: Board games")]
    assert post() == []


def test_every_week_after_skipping_the_one_that_is_on(hosted, go, post):
    start = at(TODAY - timedelta(days=1), 0, 5)
    end = (start + timedelta(hours=47)).isoformat()
    event_id = hosted(start=start, end_datetime=end, weekly=True, guest_list=True)
    for change in ({"day": start.date(), "going": False}, {}):
        assert go(A, event_id, guest_list=True, **change).status_code == 204
    [message] = post()
    later = TODAY - timedelta(days=1) + WEEK
    assert f"{later:%a, %b} {later.day}, 12:05 AM" in text_of(message)


def test_the_line_moves_with_its_date(hosted, sign_up, edit, post):
    event_id = hosted(guest_list=True, spots=1, weekly=True)
    sign_up(event_id, A, B, day=SOON)
    post()
    edit(event_id, **times(at(SOON + timedelta(days=1))))
    # They hear that it moved, and not again that they wait.
    assert {subject[:5] for _, subject in told(post(later=True))} == {"Moved"}


# --- Moved ---


def test_everyone_who_goes_or_waits_hears_that_it_moved(hosted, sign_up, edit, post):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B)
    post()
    message = "The kitchen opens later.\nSee you at 8 <3"
    edit(event_id, **times(at(SOON, 20)), message=message)

    assert post() == []
    messages = post(later=True)
    assert told(messages) == [
        ("0", "Moved to 8 PM: Board games"),
        ("1", "Moved to 8 PM: Board games"),
    ]
    text = text_of(messages[0])
    assert "Was: 6 PM\nNow: 8 PM" in text
    assert f'"{message}"\nTest User\n' in text
    assert "Tepper 1300, same location" in text
    assert "later.<br>See you at 8 &lt;3" in html_of(messages[0])
    assert "Give up my spot" in text
    assert "Leave the waitlist" in text_of(messages[1])
    assert post(later=True) == []


def test_several_edits_are_one_email(hosted, go, edit, post):
    event_id = hosted()
    go(A, event_id)
    edit(event_id, **times(at(SOON, 20)), message="Sorry")
    edit(event_id, **times(at(SOON, 21)))
    edit(event_id, title="Chess")
    [message] = post(later=True)
    assert told([message]) == [("0", "Moved to 9 PM: Chess")]
    assert "Was: 6 PM" in text_of(message)
    assert '"Sorry"' in text_of(message)

    # What was sent is what they know, so the next one starts from there.
    edit(event_id, **times(at(SOON, 18)))
    [message] = post(later=True)
    assert "Was: 9 PM\nNow: 6 PM" in text_of(message)


def test_a_change_that_is_taken_back_sends_nothing(hosted, go, edit, post):
    event_id = hosted()
    go(A, event_id)
    edit(event_id, **times(at(SOON, 20)), location="Wean 5")
    edit(event_id, **times(at(SOON, 18)))
    edit(event_id, location="Tepper 1300")
    assert post(later=True) == []


def test_another_day_and_another_place(hosted, go, edit, post):
    event_id = hosted()
    go(A, event_id)
    day = SOON + timedelta(days=2)
    edit(event_id, **times(at(day)), location="DH 2315")
    [message] = post(later=True)
    assert f"Now: {day:%a, %b} {day.day}" in text_of(message)
    assert "DH 2315, was Tepper 1300" in text_of(message)

    edit(event_id, location="DH 1212")
    [message] = post(later=True)
    assert told([message]) == [("0", "Moved to DH 1212: Board games")]
    assert "Was: DH 2315\nNow: DH 1212" in text_of(message)


def test_what_is_not_a_move(hosted, go, edit, post):
    event_id = hosted()
    go(A, event_id)
    edit(event_id, title="Chess", description="Bring a board", message="Hi")
    edit(event_id, location="Tepper  1300")
    assert post(later=True) == []


def test_nobody_hears_of_what_they_did(hosted, go, edit, api, post):
    event_id = hosted()
    go(BOB, event_id)
    go(A, event_id)
    edit(event_id, **times(at(SOON, 20)))
    assert told(post(later=True)) == [("0", "Moved to 8 PM: Board games")]
    api("DELETE", f"/events/{event_id}", BOB)
    assert [who for who, _ in told(post(later=True))] == ["0"]


def test_whoever_left_hears_nothing(hosted, go, edit, post):
    event_id = hosted()
    go(A, event_id)
    edit(event_id, **times(at(SOON, 20)))
    go(A, event_id, going=False)
    assert post(later=True) == []


def test_a_site_admin_does_not_speak_for_the_host(db, hosted, go, edit, post):
    event_id = hosted()
    go(A, event_id)
    edit(event_id, SITE_ADMIN, **times(at(SOON, 20)), message="Wrong time")
    [message] = post(later=True)
    assert '"Wrong time"\nCMU Cal\n' in text_of(message)


@pytest.mark.parametrize("message", [5, "x" * 501])
def test_a_message_is_a_short_text(hosted, edit, api, message):
    event_id = hosted()
    assert edit(event_id, message=message).status_code == 400
    gone = api("DELETE", f"/events/{event_id}", BOB, message=message)
    assert gone.status_code == 400


# --- Canceled ---


def test_canceled(hosted, sign_up, edit, api, post):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B)
    post()
    edit(event_id, **times(at(SOON, 20)))
    api("DELETE", f"/events/{event_id}", BOB, message="No food")

    assert post() == []
    messages = post(later=True)
    # And not that it moved.
    day = f"{SOON:%a, %b} {SOON.day}"
    assert told(messages) == [
        ("0", f"Canceled: Board games, {day}"),
        ("1", f"Canceled: Board games, {day}"),
    ]
    assert '"No food"\nTest User\n' in text_of(messages[0])


# --- What an import changes ---


@pytest.fixture
def imported(db, hosted, go, world):
    """An event from a list, and what reads the list again."""
    source = "https://club.test/1"
    event_id = hosted(user=SITE_ADMIN, org_id=world["org1"])
    event = db.get(Event, event_id)
    event.source_url, event.user_edited = source, None
    db.commit()
    names = ("org_id", "category_id", "event_timezone", "is_all_day", "semester")
    same = {name: getattr(event, name) for name in (*names, "title", "location")}

    def read(start=None, **fields):
        start = start or at(SOON)
        end = start + timedelta(hours=1)
        listing = {
            **same,
            "source_url": source,
            "start_datetime": start,
            "end_datetime": end,
            **fields,
        }
        lists = [] if fields.get("gone") else [Listing(listing)]
        sync(
            db,
            None,
            lists,
            Event.source_url.like("https://club.test/%"),
            [lambda e: e.source_url],
        )
        db.commit()

    go(A, event_id)
    return read


def test_an_import_moves_an_event(imported, post):
    imported(at(SOON, 20))
    [message] = post(later=True)
    assert told([message]) == [("0", "Moved to 8 PM: Board games")]


def test_an_import_that_writes_the_place_in_another_way(imported, post):
    imported(location="Tepper Building, Room 1300")
    assert post(later=True) == []


def test_an_import_cancels_an_event(imported, post):
    imported(gone=True)
    assert [subject[:9] for _, subject in told(post(later=True))] == ["Canceled:"]


def test_an_event_with_another_number_is_still_on(imported, post, db):
    imported(source_url="https://club.test/2")
    assert db.query(Event).filter_by(source_url="https://club.test/1").count() == 0
    assert post(later=True) == []


# --- Requests ---


@pytest.fixture
def ask(api, world):
    def send(user=ALICE, **body):
        response = api("POST", "/claims", user, **{"note": "president", **body})
        assert response.status_code == 201
        return response.json["id"]

    return send


def test_a_request_goes_to_those_who_can_decide_it(ask, world, post):
    ask(org_id=world["org1"])
    # Carol has only one part of it.
    [message] = post()
    assert (message["To"], message["Subject"]) == (
        BOB["email"],
        "alice asked to manage Org One",
    )
    assert '"president"' in text_of(message)
    assert "?open=manage-" in text_of(message)


def test_a_second_host_is_asked_and_speaks_for_itself(db, world, api, hosted, go, post):
    db.add(Admin(user_id=world["alice"], org_id=world["org2"], role="manager"))
    db.commit()
    event_id = hosted(org_id=world["org1"])
    for _ in range(2):
        api("PUT", f"/events/{event_id}/host", BOB, org_id=world["org2"])
    [message] = post()
    asked = "Org One invited Org Two to co-host Board games"
    assert (message["To"], message["Subject"]) == (ALICE["email"], asked)
    assert f"https://cal.test/events/{event_id}?day=" in text_of(message)
    asked = [
        api("PUT", f"/events/{event_id}/host", BOB, andrew_id=user).status_code
        for user in ("carol", "alice")
    ]
    assert asked == [204, 204]
    post()
    db.merge(EventHost(event_id=event_id, org_id=world["org2"], andrew_id=None))
    db.commit()

    api("POST", f"/events/{event_id}/host", ALICE)
    go(CAROL, event_id)
    api("DELETE", f"/events/{event_id}", ALICE, message="Snow")
    # Bob, who put it on, hears of it too.
    message, other = post(later=True)
    assert {message["To"], other["To"]} == {BOB["email"], CAROL["email"]}
    assert "alice, Org Two" in text_of(message)
    assert "Org One and Org Two" in text_of(message)


def test_a_request_that_only_site_admins_can_decide_is_no_email(ask, world, post, db):
    ask(org_id=world["org2"])
    ask(name="Robotics Club", kind="club")
    # Its admin was added, but never signed in.
    dan = User(email="dan@andrew.cmu.edu")
    db.add(dan)
    db.flush()
    db.add(Admin(user_id=dan.id, org_id=world["org2"], role="admin"))
    db.commit()
    ask(CAROL, org_id=world["org2"])
    assert db.query(Email).count() == 0
    assert post() == []


def test_what_became_of_a_request(ask, api, world, post):
    yes, no = ask(org_id=world["org1"]), ask(org_id=world["org2"])
    new = ask(name="Robotics Club", kind="club")
    post()
    api("POST", f"/claims/{yes}", BOB, approve=True)
    api("POST", f"/claims/{no}", SITE_ADMIN, approve=False)
    api("POST", f"/claims/{new}", SITE_ADMIN, approve=True)
    messages = post()
    assert {m["To"] for m in messages} == {ALICE["email"]}
    assert [str(m["Subject"]) for m in messages] == [
        "You can now manage Org One",
        "Your request to manage Org Two was declined",
        "You can now manage Robotics Club",
    ]
    assert f"https://cal.test/clubs/{world['org1']}" in text_of(messages[0])


def test_whoever_approves_themselves_knows(ask, api, world, post):
    claim = ask(SITE_ADMIN, org_id=world["org1"])
    post()
    api("POST", f"/claims/{claim}", SITE_ADMIN, approve=True)
    assert post() == []


# --- The evening before ---


@pytest.fixture
def evening(db, post):
    """The evening before SOON, which is today."""

    def run(hour=18):
        evening_emails._told.clear()
        now = datetime.combine(TODAY, datetime.min.time(), DEFAULT_TZ)
        db.expire_all()
        tell_about_tomorrow(db, now.replace(hour=hour, minute=1))
        return post()

    return run


def test_one_email_that_fails_does_not_stop_the_others(
    api, hosted, go, edit, post, evening, monkeypatch
):
    ids = [hosted(title=title) for title in ("Chess", "Go")]
    for user, event_id in ((A, ids[0]), (B, ids[1])):
        go(user, event_id)
        edit(event_id, location="Wean Hall")
        api("PATCH", "/me/emails", user, reminders=True)

    def fail(letter, *rest, **more):
        if "Chess" in letter.subject:
            raise ValueError("It has no words")
        return to_send(letter, *rest, **more)

    for module in (event_emails, evening_emails):
        monkeypatch.setattr(module, "to_send", fail)
    assert told(post(later=True)) == [("1", "Moved to Wean Hall: Go")]
    assert told(evening()) == [("1", "Tomorrow, 6 PM: Go")]
    # Nor is it tried again and again.
    monkeypatch.setattr(event_emails, "to_send", to_send)
    assert post() == []


def test_a_reminder_is_for_those_who_asked_for_it(api, hosted, go, sign_up, evening):
    first = hosted(start=at(SOON, 19))
    second = hosted(start=at(SOON, 21), title="Trivia", guest_list=True, spots=1)
    hosted(start=at(SOON, 20), title="Not mine")
    later = hosted(start=at(SOON + timedelta(days=1)), title="Later")
    sign_up(second, C, A)
    for user in (A, B):
        go(user, first)
        go(user, later)
    api("PATCH", "/me/emails", A, reminders=True)
    # Whoever waits does not go.
    assert [s for _, s in told(evening()) if s.startswith("Tomorrow")] == [
        "Tomorrow, 7 PM: Board games"
    ]
    assert evening() == []


def test_a_reminder_of_two_events(api, hosted, go, evening):
    for hour, title in ((21, "Trivia"), (19, "Chess")):
        go(A, hosted(start=at(SOON, hour), title=title))
    api("PATCH", "/me/emails", A, reminders=True)
    [message] = evening()
    assert message["Subject"] == "Tomorrow, 7 PM: Chess and 1 more"
    text = text_of(message)
    assert text.index("7 - 8 PM\nChess") < text.index("9 - 10 PM\nTrivia")
    assert message["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"


@pytest.mark.parametrize("hour", [17, 22])
def test_reminders_come_in_the_evening(api, hosted, go, evening, hour):
    go(A, hosted())
    api("PATCH", "/me/emails", A, reminders=True)
    assert evening(hour) == []


def test_the_host_hears_how_many_come(api, hosted, sign_up, evening, db, world):
    event_id = hosted(org_id=world["org1"], guest_list=True, spots=2)
    hosted(org_id=world["org1"], guest_list=True, title="Nobody yet")
    sign_up(event_id, A, B, C)
    # Bob wrote it, so Dan does not hear of it.
    dan = User(email="dan@andrew.cmu.edu", oidc_sub="sub-dan")
    db.add(dan)
    db.flush()
    db.add(Admin(user_id=dan.id, org_id=world["org1"], role="admin"))
    db.commit()
    [message] = [m for m in evening() if "signed up for" in m["Subject"]]
    assert (message["To"], message["Subject"]) == (
        BOB["email"],
        "2 signed up for tomorrow: Board games",
    )
    assert "of 2 spots taken\n1 on the waitlist" in text_of(message)


# --- Turning them off ---


def test_which_emails_someone_gets(api, monkeypatch):
    assert api("GET", "/me/emails").status_code == 401
    start = {"reminders": False, "counts": True, "is_on": True}
    assert api("GET", "/me/emails", A).json == start
    changed = api("PATCH", "/me/emails", A, reminders=True).json
    assert changed == api("GET", "/me/emails", A).json == {**start, "reminders": True}
    for bad in ({"reminders": 1}, {"moved": False}, {"week": True}):
        assert api("PATCH", "/me/emails", A, **bad).status_code == 400
    assert api("GET", "/me/emails", B).json == start
    monkeypatch.setenv("EMAIL_WEEK", "on")
    assert api("PATCH", "/me/emails", B, week=True).json == {**start, "week": True}


def test_unsubscribing_takes_a_click_and_no_sign_in(api, client, hosted, go, evening):
    go(A, hosted())
    api("PATCH", "/me/emails", A, reminders=True)
    [message] = evening()
    url = message["List-Unsubscribe"].strip("<>")
    assert url in text_of(message)
    assert url in html_of(message)
    path = url.removeprefix("https://api.cal.test")

    page = client.get(path)
    assert page.status_code == 200
    assert '<form method="post">' in page.text
    assert api("GET", "/me/emails", A).json["reminders"] is True

    assert client.post(path, data={"List-Unsubscribe": "One-Click"}).status_code == 200
    assert api("GET", "/me/emails", A).json == {
        "reminders": False,
        "counts": True,
        "is_on": True,
    }
    assert client.post(path[:-3] + "abc").status_code == 404


# --- How they look ---


def test_a_place_on_campus_is_drawn(db, hosted, sign_up, post, campus):
    event_id = hosted(guest_list=True, location="DH 1212")
    sign_up(event_id, A)
    [message] = post()
    html = html_of(message)
    assert "https://cal.test/places/DH/map.png" in html
    assert 'alt="Map of campus with Doherty Hall"' in html
    assert f"/events/{event_id}/poster?day={SOON}&amp;shape=tall" in html
    assert "DH 1212, Doherty Hall" in text_of(message)
    assert "Directions: https://cmumaps.com/40.4422,-79.9438?" in text_of(message)


@pytest.fixture
def campus(db):
    for code, name, door in (
        ("DH", "Doherty Hall", "40.4422,-79.9438"),
        ("WEH", "Wean Hall", "40.4427,-79.9458"),
        ("CUT", "The Cut", None),
    ):
        db.add(
            Place(
                code=code,
                kind="outdoor" if code == "CUT" else "building",
                name=name,
                latitude=40.44,
                longitude=-79.94,
                door=door,
            )
        )
    db.commit()


@pytest.mark.parametrize(
    "location, code",
    [
        ("DH 1212", "DH"),
        ("Room DH-A302", "DH"),
        ("Doherty Hall", "DH"),
        ("CUT", "CUT"),
        ("DH 1212 and WEH 5403", None),
        ("Wean Hall, University of Pittsburgh", None),
        ("The Cutting Edge", None),
        ("", None),
    ],
)
def test_a_building_is_only_named_when_it_is_certain(db, campus, location, code):
    found = building_of(location, load_buildings(db))
    assert (found and found.code) == code


def test_a_title_cannot_break_an_email(hosted, sign_up, post):
    title = "Line\r\nBcc: x@y.test <script>alert(1)</script> \u00e9"
    sign_up(hosted(guest_list=True, title=title), A)
    [message] = post()
    assert message["Bcc"] is None
    assert "<script>" not in html_of(message)
    assert "&lt;script&gt;" in html_of(message)


def test_one_of_each(
    db, folder, campus, api, hosted, sign_up, go, edit, ask, evening, post, world
):
    """All of them, one time. MAIL_EXAMPLES is a folder that keeps them, to look at in a browser."""
    names = ("Amy Lin", "Bo Chen", "Cat Rivera", "Dev Shah")
    for user, name in zip((BOB, A, B, C), names):
        api("GET", "/schedule", user)
        first, last = name.split()
        db.query(User).filter_by(email=user["email"]).update(
            {"fname": first, "lname": last}
        )
    club = db.get(Organization, world["org1"])
    club.unique_name = "Taiwanese Students Association"
    db.get(Organization, world["org2"]).unique_name = "Board Game Club"
    db.commit()
    dumplings = {
        "org_id": world["org1"],
        "title": "Late Night Dumplings",
        "location": "DH 1212",
        "guest_list": True,
    }

    def event(start=at(SOON, 19), **fields):
        end = (start + timedelta(hours=2)).isoformat()
        return hosted(start=start, end_datetime=end, **{**dumplings, **fields})

    event_id = event(spots=1)
    kept = {}

    def keep(*names, messages):
        assert len(messages) == len(names), told(messages)
        kept.update(zip(names, messages))

    sign_up(event_id, A, B, C)
    keep("signed-up", "waitlist", "waitlist-second", messages=post())
    go(A, event_id, going=False)
    keep("you-are-in", messages=post())
    start = at(SOON, 20)
    later = {
        "start_datetime": start.isoformat(),
        "end_datetime": (start + timedelta(hours=2)).isoformat(),
    }
    kitchen = (
        "The kitchen in Doherty opens an hour later than we thought. See you at 8."
    )
    edit(event_id, **later, message=kitchen)
    keep("moved", "moved-waitlist", messages=post(later=True))
    edit(event_id, location="WEH 5403")
    keep("moved-place", "moved-place-waitlist", messages=post(later=True))
    api("PATCH", "/me/emails", B, reminders=True)
    keep("reminder", "host-count", messages=evening())
    api("DELETE", f"/events/{event_id}", BOB, message="The kitchen is closed. Sorry.")
    keep("canceled", "canceled-waitlist", messages=post(later=True))

    weekly = event(repeats={"frequency": "WEEKLY", "count": 6}, title="Mandarin Table")
    sign_up(weekly, D)
    keep("signed-up-every-week", messages=post())
    day = at(SOON + timedelta(days=1), 19)
    edit(
        weekly,
        start_datetime=day.isoformat(),
        end_datetime=(day + timedelta(hours=1)).isoformat(),
    )
    keep("moved-day-every-week", messages=post(later=True))
    for hour, title in ((10, "Bubble Tea Study Break"), (19, "Trivia Night")):
        go(B, event(at(SOON, hour), title=title, guest_list=False))
    evening_emails._told.clear()
    db.query(Email).filter(Email.kind == "reminder").delete()
    db.commit()
    keep("reminder-two", messages=evening())

    when = {
        "first_day": SOON.isoformat(),
        "last_day": SOON.isoformat(),
        "day_start": 540,
        "day_end": 1320,
        "minutes": 60,
    }
    asked = {"title": "15-440 project", "location": "GHC 4401", **when}
    plan = api("POST", "/plans", BOB, event_timezone="America/New_York", **asked)
    link = f"/plans/{plan.get_json()['token']}"
    assert api("PUT", f"{link}/answer", A, busy={}).status_code == 204
    api("POST", f"{link}/event", BOB, start=at(SOON, 16).isoformat())
    keep("time", messages=post())

    claims = [
        ask(A, org_id=world["org1"], note="I'm the new treasurer"),
        ask(A, org_id=world["org2"], note="I'm the president"),
    ]
    keep("asked", messages=post())
    for claim, approve in zip(claims, (True, False)):
        api("POST", f"/claims/{claim}", SITE_ADMIN, approve=approve)
    keep("approved", "declined", messages=post())

    for message in kept.values():
        both = text_of(message) + html_of(message)
        assert "!" not in text_of(message)
        assert "\u2014" not in both
        assert "None" not in both
        assert "{{" not in both and "{%" not in both
        assert len(message.as_bytes()) < 100_000  # Gmail cuts off longer ones

    if keep_in := os.getenv("MAIL_EXAMPLES"):
        shutil.rmtree(keep_in, ignore_errors=True)
        Path(keep_in).mkdir(parents=True)
        for number, (name, message) in enumerate(kept.items(), 1):
            path = Path(keep_in, f"{number:02}-{name}")
            path.with_suffix(".eml").write_bytes(message.as_bytes())
            path.with_suffix(".html").write_text(html_of(message), encoding="utf-8")
            path.with_suffix(".txt").write_text(text_of(message), encoding="utf-8")
