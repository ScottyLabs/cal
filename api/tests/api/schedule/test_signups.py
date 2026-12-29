"""Events with a number of spots, a last day to sign up, or only for people with the link."""

# ruff: noqa: F401, F811

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier

import pytest
from icalendar import Calendar
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

from app.models import going
from app.models.event_occurrence import build_occurrences, extend_occurrences
from app.models.free_times import load_everyone
from app.models.going import schedule_going
from app.models.models import (
    Admin,
    CalendarSource,
    Course,
    Event,
    Organization,
    Schedule,
    User,
    UserSavedEvent,
)
from app.services.calendar_sync import import_calendar
from app.services.google_service import google_copies
from app.services.public_page import Page
from app.services.save_events import Listing, sync

from ...ical.test_reader import calendar
from ...ical.test_reader import event as entry
from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN
from .test_hosting import (
    FIRST,
    TODAY,
    WEEK,
    api,
    at,
    edit,
    go,
    host,
    hosted,
    page,
    student,
)

SOON = TODAY + timedelta(days=1)
A, B, C, D = (student(n) for n in range(4))


@pytest.fixture
def sign_up(api, go):
    # In the order of their ids, so that a line in another one is that of their answers.
    for user in (A, B, C, D):
        api("GET", "/schedule", user)

    def put(event_id, *users, day=None):
        for user in users:
            response = go(user, event_id, day, guest_list=True)
            assert response.status_code == 204, response.get_json()

    return put


@pytest.fixture
def line(api):
    """Who is in, and who waits, as the host sees them."""

    def get(event_id, day=None):
        query = f"?day={day}" if day else ""
        found = api("GET", f"/events/{event_id}/guests{query}", BOB).json["guests"]
        numbers = [(int(guest["email"][7]), guest["waiting"]) for guest in found]
        return [n for n, waits in numbers if not waits], [n for n, w in numbers if w]

    return get


@pytest.fixture
def sessions(api):
    """{day: (going, waiting)} of an event on the calendar of someone."""

    def get(event_id, user, path="/calendar"):
        days = f"start={TODAY}&end={TODAY + timedelta(days=40)}"
        return {
            session["day"]: (session["going"], session["waiting"])
            for session in api("GET", f"{path}?{days}", user).json
            if session["event_id"] == event_id
        }

    return get


@pytest.fixture
def going_of(db):
    def get(user):
        db.expire_all()
        schedule = (
            db.query(Schedule).join(User).filter(User.email == user["email"]).one()
        )
        return schedule_going(db, schedule)

    return get


def times(start):
    return {
        "start_datetime": start.isoformat(),
        "end_datetime": (start + timedelta(hours=1)).isoformat(),
    }


# --- Writing them ---


def test_what_a_host_writes_comes_back(api, hosted, edit, page):
    closes = at(TODAY, 12)
    event_id = hosted(guest_list=True, spots=12, signup_closes=closes.isoformat())
    for body in (page(event_id), api("GET", f"/events/{event_id}", BOB).json):
        assert (body["spots"], body["signup_url"], body["is_listed"]) == (
            12,
            None,
            True,
        )
    assert datetime.fromisoformat(page(event_id)["signup_closes"]) == closes

    # They end together with the guest list.
    assert edit(event_id, guest_list=False).status_code == 400
    elsewhere = {
        "guest_list": False,
        "spots": None,
        "signup_closes": None,
        "signup_url": "https://forms.test/1?a=b",
        "is_listed": False,
    }
    assert edit(event_id, signup_url="https://forms.test").status_code == 400
    assert edit(event_id, **elsewhere).status_code == 200
    assert elsewhere.items() <= page(event_id, user=BOB).items()


# --- The line ---


def test_the_first_are_in_and_the_others_wait(hosted, sign_up, line, page, sessions):
    event_id = hosted(guest_list=True, spots=2)
    sign_up(event_id, A)
    body = page(event_id)
    # The number of people is only for the host when it is small, but not what is left.
    assert (body["going"], body["taken"], body["waiting"]) == (None, 1, 0)

    sign_up(event_id, C, B, D)

    assert line(event_id) == ([0, 2], [1, 3])
    body = page(event_id, user=BOB)
    assert (body["going"], body["taken"], body["waiting"]) == (2, 2, 2)
    assert body["first_time"] == 2
    you = {user["sub"]: page(event_id, user=user)["you"] for user in (A, B, C, D)}
    assert [(y["going"], y["waiting"]) for y in you.values()] == [
        (True, None),
        (False, 1),
        (True, None),
        (False, 2),
    ]
    day = SOON.isoformat()
    assert sessions(event_id, C) == {day: (True, False)}
    assert sessions(event_id, B) == {day: (False, True)}


def test_the_line_moves_up_by_itself(hosted, sign_up, go, edit, line):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B, C, D)

    go(A, event_id, going=False)
    assert line(event_id) == ([1], [2, 3])
    # Whoever comes back is last.
    sign_up(event_id, A)
    assert line(event_id) == ([1], [2, 3, 0])

    assert edit(event_id, spots=3).status_code == 200
    assert line(event_id) == ([1, 2, 3], [0])
    edit(event_id, spots=2)
    assert line(event_id) == ([1, 2], [3, 0])
    edit(event_id, spots=None)
    assert line(event_id) == ([1, 2, 3, 0], [])


def test_a_host_takes_someone_off_the_list(api, hosted, sign_up, line, sessions):
    weekly = hosted(weekly=True, start=at(SOON), guest_list=True, spots=1)
    once = hosted(guest_list=True, spots=1, title="Dinner")

    def remove(event_id, number, user=BOB, day=SOON):
        names = api("GET", f"/events/{event_id}/guests?day={day}", BOB).json["guests"]
        ids = {int(guest["email"][7]): guest["id"] for guest in names}
        path = f"/events/{event_id}/guests/{ids[number]}?day={day}"
        return api("DELETE", path, user).status_code

    def heard(user):
        rows = api("GET", "/me/updates", user).json["updates"]
        return [change["kind"] for row in rows for change in row["changes"]]

    for event_id in (weekly, once):
        sign_up(event_id, A, B, day=SOON)
        assert remove(event_id, 0, user=A) == 403
        assert remove(event_id, 0) == 204
        assert line(event_id, SOON) == ([1], [])
        assert not any(sessions(event_id, A)[SOON.isoformat()])
    assert (heard(A), heard(B)) == (["removed"] * 2, ["in"] * 2)
    # They are last in line then.
    sign_up(once, A)
    assert line(once) == ([1], [0])
    assert heard(A) == ["removed"]


def test_saying_yes_again_changes_nothing(hosted, sign_up, line):
    once = hosted(guest_list=True, spots=1)
    weekly = hosted(guest_list=True, spots=1, weekly=True, title="Chess")
    for event_id, day in ((once, None), (once, SOON), (weekly, SOON)):
        sign_up(event_id, A, B, C, day=day)
        sign_up(event_id, A, B, day=day)
        assert line(event_id) == ([0], [1, 2])


def test_the_same_moment_has_an_order_too(hosted, sign_up, line, db):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B, C)
    db.query(UserSavedEvent).update({"saved_at": at(TODAY)})
    db.commit()
    assert line(event_id) == ([0], [1, 2])


def test_each_date_has_its_own_line(hosted, sign_up, go, line, page, sessions):
    event_id = hosted(guest_list=True, spots=1, weekly=True)
    every = go(A, event_id, guest_list=True)
    assert every.status_code == 409
    assert "one date" in every.get_json()["error"]

    sign_up(event_id, A, B, day=SOON)
    sign_up(event_id, B, A, day=SOON + WEEK)

    assert line(event_id, SOON) == ([0], [1])
    assert line(event_id, SOON + WEEK) == ([1], [0])
    assert line(event_id, SOON + 2 * WEEK) == ([], [])
    assert page(event_id, SOON + WEEK, A)["you"]["waiting"] == 1
    found = sessions(event_id, B)
    assert found[SOON.isoformat()] == (False, True)
    assert found[(SOON + WEEK).isoformat()] == (True, False)


def test_spots_that_come_when_people_already_go_every_week(
    db, hosted, sign_up, go, edit, line, sessions, going_of
):
    event_id = hosted(guest_list=True, weekly=True)
    sign_up(event_id, A, B)
    sign_up(event_id, C, day=SOON)
    assert edit(event_id, spots=1).status_code == 200
    assert line(event_id, SOON) == ([0], [1, 2])

    # One date is left, and coming back to it is not a way to the front.
    assert go(A, event_id, SOON, going=False).status_code == 204
    assert line(event_id, SOON) == ([1], [2])
    assert line(event_id, SOON + WEEK) == ([0], [1])
    sign_up(event_id, A, day=SOON)
    assert line(event_id, SOON) == ([1], [2, 0])

    # Google has the series of B without the weeks that B waits for.
    copies = google_copies(db, going_of(B))
    assert copies.keys() == {str(event_id)}
    lines = "".join(copies[str(event_id)].body["recurrence"])
    assert f"{SOON + WEEK:%Y%m%d}T" in lines
    assert f"{SOON:%Y%m%d}T" not in lines

    # Leaving all of them always works.
    assert go(A, event_id, going=False).status_code == 204
    assert line(event_id, SOON + WEEK) == ([1], [])


def test_who_waits_is_not_there_yet(api, client, db, hosted, sign_up, go, going_of):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B)

    def feed(user):
        schedule = api("GET", "/schedule", user).json["schedule_id"]
        token = api("POST", f"/schedules/{schedule}/feed", user).json["token"]
        data = client.get(f"/api/feeds/{token}.ics").data
        return len(Calendar.from_ical(data).walk("VEVENT"))

    def busy(user):
        """As it counts for the free times of followers."""
        id_ = db.query(User.id).filter_by(email=user["email"]).scalar()
        return load_everyone(db, {id_: set()})[id_].on(event_id, SOON)

    def everywhere(user):
        return feed(user), len(google_copies(db, going_of(user))), busy(user)

    assert everywhere(A) == (1, 1, True)
    assert everywhere(B) == (0, 0, False)
    go(A, event_id, going=False)
    assert everywhere(B) == (1, 1, True)


def test_a_host_is_at_their_own_event_that_is_full(hosted, sign_up, sessions, page):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, BOB)
    assert sessions(event_id, BOB) == {SOON.isoformat(): (True, False)}
    assert page(event_id, user=BOB)["you"]["waiting"] is None


def test_who_waits_hears_of_a_canceled_event_too(api, hosted, sign_up):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B)
    api("DELETE", f"/events/{event_id}", BOB)
    found = api("GET", f"/calendar?start={TODAY}&end={TODAY + WEEK}", B).json
    assert [session["canceled"] for session in found] == [True]


# --- When it moves ---


def test_the_line_stays_when_an_event_moves(hosted, sign_up, edit, line):
    once = hosted(guest_list=True, spots=1)
    sign_up(once, C, A, B)
    assert edit(once, **times(at(SOON + timedelta(days=3)))).status_code == 200
    assert line(once) == ([2], [0, 1])

    # It starts to repeat, moves to another day, and happens once again.
    weekly = {"frequency": "WEEKLY", "count": 3}
    assert edit(once, repeats=weekly).status_code == 200
    assert line(once) == ([2], [0, 1])
    assert edit(once, **times(at(SOON + timedelta(days=4)))).status_code == 200
    assert line(once) == ([2], [0, 1])
    assert edit(once, repeats=None).status_code == 200
    assert line(once) == ([2], [0, 1])
    sign_up(once, C, A)
    assert line(once) == ([2], [0, 1])


def test_an_import_leaves_sign_ups_alone(db, hosted, sign_up, line, world):
    source = "https://club.test/1"
    event_id = hosted(org_id=world["org1"])
    event = db.get(Event, event_id)
    event.source_url, event.user_edited = source, None
    db.commit()
    chosen = {"guest_list": True, "spots": 1, "signup_minutes": 6 * 60}
    for name, value in chosen.items():
        setattr(event, name, value)
    db.commit()
    sign_up(event_id, B, A)
    chosen["is_listed"] = event.is_listed = False
    db.commit()

    names = ("org_id", "category_id", "event_timezone", "is_all_day", "semester")
    fields = {name: getattr(event, name) for name in names}
    start = at(SOON + timedelta(days=2))
    moved = Listing(
        {
            **fields,
            "title": "New title",
            "location": "Wean",
            "source_url": source,
            "start_datetime": start,
            "end_datetime": start + timedelta(hours=1),
        }
    )
    sync(db, None, [moved], Event.source_url == source, [lambda e: e.source_url])
    db.commit()
    db.expire_all()

    event = db.get(Event, event_id)
    assert (event.title, event.start_datetime) == ("New title", start)
    assert {name: getattr(event, name) for name in chosen} == chosen
    assert line(event_id) == ([1], [0])


def test_sign_ups_do_not_stop_an_import(db, hosted, edit, world):
    event_id = hosted(org_id=world["org1"])
    event = db.get(Event, event_id)
    event.source_url, event.user_edited = "https://club.test/1", None
    db.commit()
    closes = at(TODAY).isoformat()
    edit(event_id, guest_list=True, spots=3, signup_closes=closes, is_listed=False)
    db.expire_all()
    assert (event.spots, event.user_edited) == (3, None)


def test_lists_say_where_people_sign_up(db, api, hosted, edit, page):
    """What a host sets counts more than what its source says, also that there is nothing to do."""
    event_id = hosted()
    event = db.get(Event, event_id)
    event.source_signup_url = "https://source.test/1"
    db.commit()

    def said():
        days = f"start={SOON}&end={SOON + WEEK}"
        [session] = api("GET", f"/calendar?{days}", A).json
        assert session.get("signup_url") == page(event_id)["signup_url"]
        return session.get("signup_url")

    assert said() == "https://source.test/1"
    edit(event_id, signup_url="https://here.test/1")
    assert said() == "https://here.test/1"
    edit(event_id, signup_url="https://source.test/1")
    edit(event_id, signup_url=None)
    assert said() is None
    edit(event_id, guest_list=True)
    assert said() is None


# --- How many, in lists ---


@pytest.fixture
def crowds(api, monkeypatch):
    monkeypatch.setattr(going, "CROWD", 3)
    monkeypatch.setattr(going, "FEW_SPOTS", 1)
    return lambda: api("GET", "/events/crowds").json


def test_lists_say_how_many_go_only_from_many_on(crowds, hosted, go):
    event_id = hosted(weekly=True, start=at(SOON))
    first, second, third = (f"{event_id}/{SOON + n * WEEK}" for n in range(3))
    # Its host is no guest.
    go(BOB, event_id)
    for user in (A, B):
        go(user, event_id)
    go(C, event_id, SOON)
    assert crowds() == {first: {"going": 3}}
    go(D, event_id)
    assert crowds()[first] == {"going": 4}
    assert crowds()[second] == {"going": 3}
    go(A, event_id, SOON + WEEK, going=False)
    assert second not in crowds()
    assert crowds()[third] == {"going": 3}


def test_lists_say_how_many_spots_are_left_only_when_few_are(
    crowds, hosted, sign_up, edit, api, world
):
    event_id = hosted(guest_list=True, spots=3, org_id=world["org1"])
    key = f"{event_id}/{SOON}"

    def said():
        club = api("GET", f"/organizations/{world['org1']}/summary").json
        [series] = club["upcoming"]
        assert series["crowd"] == crowds().get(key)
        return series["crowd"]

    sign_up(event_id, A)
    assert said() is None
    sign_up(event_id, B)
    assert said() == {"left": 1}
    sign_up(event_id, C, D)
    assert said() == {"left": 0}
    edit(event_id, spots=20)
    assert said() is None
    edit(event_id, is_listed=False)
    assert crowds() == {}


# --- Until when ---


def test_after_the_last_day_people_only_leave(hosted, sign_up, go, edit, page):
    event_id = hosted(guest_list=True)
    sign_up(event_id, A)
    past = datetime.now(timezone.utc) - timedelta(minutes=1)
    assert edit(event_id, signup_closes=past.isoformat()).status_code == 200

    late = go(B, event_id, guest_list=True)
    assert late.status_code == 409
    assert "closed" in late.get_json()["error"]
    assert go(A, event_id, going=False).status_code == 204
    assert page(event_id, user=A)["you"]["going"] is False

    edit(event_id, signup_closes=None)
    sign_up(event_id, B)


def test_each_date_closes_as_long_before(hosted, sign_up, go, page):
    # Three days before, at noon. So the next date is closed, and the one after is not.
    event_id = hosted(
        start=at(FIRST),
        weekly=True,
        guest_list=True,
        signup_closes=at(FIRST - timedelta(days=3), 12).isoformat(),
    )
    this = FIRST + 2 * WEEK
    for day in (this, this + 3 * WEEK):
        closes = datetime.fromisoformat(page(event_id, day)["signup_closes"])
        assert closes == at(day - timedelta(days=3), 12)

    assert go(A, event_id, this, guest_list=True).status_code == 409
    # Every date has the next one in it.
    assert go(A, event_id, guest_list=True).status_code == 409
    no_date = this + timedelta(days=1)
    assert go(A, event_id, no_date, guest_list=True).status_code == 409
    sign_up(event_id, A, day=this + WEEK)


def test_the_clock_changes_between_two_dates(hosted, page):
    """A Sunday in November, after a Saturday that is still on summer time."""
    first = datetime(2027, 10, 31).date()
    event_id = hosted(
        start=at(first),
        weekly=True,
        guest_list=True,
        signup_closes=at(first - timedelta(days=1), 12).isoformat(),
    )
    closes = page(event_id, first + WEEK)["signup_closes"]
    assert datetime.fromisoformat(closes) == at(first + timedelta(days=6), 12)


# --- Two at once ---


class TestTwoAtOnce:
    @pytest.fixture
    def session_factory(self, engine):
        """Really commits, because the lock has to be seen by another connection."""
        factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        with factory() as session:
            before = {
                model: set(session.scalars(session.query(model.id).statement))
                for model in (User, Organization)
            }
        yield factory
        with factory() as session:
            for model, ids in before.items():
                session.query(model).filter(model.id.not_in(ids)).delete()
            session.commit()

    @pytest.fixture
    def begin(self, engine):
        """Starts something that has to wait for what the test has locked, and gives it once it does."""
        waits = text(
            "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()"
        )
        with ThreadPoolExecutor(1) as pool, engine.connect() as other:

            def start(work, *rest):
                answer = pool.submit(work, *rest)
                while not other.scalar(waits):
                    assert not answer.done(), answer.result()
                    other.rollback()
                return answer

            yield start

    def test_who_is_told_that_they_are_in_stays_in(
        self, auth_app, begin, bearer, hosted, go, line, db
    ):
        event_id = hosted(guest_list=True, spots=1)
        for user in (A, B):
            go(user, event_id, going=False)
        b = db.query(User.id).filter_by(email=B["email"]).scalar()
        change = {"event_id": event_id, "going": True, "guest_list": True}

        def ask():
            return auth_app.test_client().put(
                "/api/calendar/going", json={"changes": [change]}, headers=bearer(**A)
            )

        # B is saving, and A asks before B is done. A share of the lock is what an event without spots gets, and is not enough to keep A waiting.
        db.get(Event, event_id, with_for_update={"read": True})
        answer = begin(ask)
        now = datetime.now(timezone.utc)
        db.add(UserSavedEvent(user_id=b, event_id=event_id, saved_at=now))
        db.commit()
        assert answer.result(5).status_code == 204

        assert line(event_id) == ([1], [0])

    @pytest.mark.parametrize("job", ["import", "later dates"])
    def test_what_a_host_saves_while_a_job_writes_stays(
        self, db, session_factory, world, hosted, begin, page, job
    ):
        event_id = hosted(org_id=world["org1"], repeats={"frequency": "WEEKLY"})
        event = db.get(Event, event_id)
        event.source_url, event.user_edited = "https://club.test/1", None
        [rule] = event.recurrence_rules
        rule.until, rule.last_generated_at = None, at(TODAY - 2 * WEEK)
        db.commit()

        names = ("org_id", "category_id", "event_timezone", "is_all_day", "semester")
        names += ("location", "source_url", "start_datetime", "end_datetime")
        fields = {name: getattr(event, name) for name in names}

        def write():
            with session_factory() as other:
                if job == "import":
                    listing = Listing({**fields, "title": "Theirs"})
                    source = Event.source_url == event.source_url
                    sync(other, None, [listing], source, [lambda e: e.source_url])
                else:
                    extend_occurrences(other)
                other.commit()

        db.get(Event, event_id, with_for_update=True, populate_existing=True)
        written = begin(write)
        event.title, event.user_edited = "Ours", [world["bob"]]
        build_occurrences(db, [event_id])
        db.commit()
        written.result(5)
        body = page(event_id)
        assert body["title"] == "Ours"
        assert len(body["next_dates"]) > 20

    def test_a_calendar_can_be_read_twice(
        self, db, world, session_factory, monkeypatch
    ):
        text = calendar(*(entry(f"e{n}") for n in range(40)))
        gate = Barrier(2)

        def get(url):
            gate.wait()
            return Page(url, 200, "text/calendar", text)

        monkeypatch.setattr("app.services.ical.get_public", get)
        monkeypatch.setattr("app.services.calendar_sync.get_session", session_factory)
        with ThreadPoolExecutor(2) as pool:
            list(pool.map(import_calendar, [world["cs1"]] * 2))
        source = db.get_one(CalendarSource, world["cs1"], populate_existing=True)
        assert source.last_sync_status == "ok"

    def test_someone_can_answer_while_an_update_for_them_is_written(
        self, hosted, go, db
    ):
        event_id = hosted()
        go(A, event_id, going=False)
        # What the foreign key of an Update asks for.
        a = db.query(User).filter_by(email=A["email"])
        a.with_for_update(read=True, key_share=True).one()
        with ThreadPoolExecutor(1) as pool:
            try:
                assert pool.submit(go, A, event_id).result(5).status_code == 204
            finally:
                db.rollback()

    def test_the_last_spot_goes_to_one(self, auth_app, bearer, hosted, go, line):
        ids = [hosted(guest_list=True, spots=1, title=title) for title in ("X", "Y")]
        for user in (A, B, C, D):
            go(user, ids[0], going=False)

        def ask(person):
            n, user = person
            client = auth_app.test_client()
            # In another order each, which must not make them wait for each other.
            changes = [
                {"event_id": id_, "going": True, "guest_list": True}
                for id_ in (ids if n % 2 else ids[::-1])
            ]
            headers = bearer(**user)
            body = {"changes": changes}
            answer = client.put("/api/calendar/going", json=body, headers=headers)
            assert answer.status_code == 204
            path = f"/api/events/{ids[0]}/page"
            return client.get(path, headers=headers).get_json()["you"]["waiting"]

        with ThreadPoolExecutor(4) as pool:
            told = list(pool.map(ask, enumerate((A, B, C, D))))

        assert sorted(told, key=lambda place: place or 0) == [None, 1, 2, 3]
        [inside], waiting = line(ids[0])
        assert told[inside] is None
        assert [told[n] for n in waiting] == [1, 2, 3]


# --- Only with the link ---

SECRET = "Unlisted soiree"


@pytest.fixture
def unlisted(db, hosted, world):
    """One each of a club, a course and a person."""
    course = Organization(unique_name="15-122 Principles", type="COURSE")
    db.add(course)
    db.flush()
    db.add(Course(course_number="15122", course_name="Principles", org_id=course.id))
    db.add(Admin(user_id=world["bob"], org_id=course.id, role="admin"))
    db.commit()
    return [
        hosted(title=SECRET, is_listed=False, start=start, weekly=True, **org)
        for org in ({"org_id": world["org1"]}, {"org_id": course.id}, {})
        for start in (at(SOON, 18), at(SOON, 20))
    ]


def test_an_unlisted_event_is_on_no_list(app, client, api, bearer, db, unlisted):
    """Every address that can be read is asked, as nobody and as someone who follows its host."""
    follower = {"sub": "sub-f", "email": "follower@andrew.cmu.edu"}
    schedule = api("GET", "/schedule", follower).json["schedule_id"]
    events = [db.get(Event, id_) for id_ in unlisted]
    for org_id in {event.org_id for event in events}:
        api("PUT", f"/schedules/{schedule}/organizations/{org_id}", follower)
    token = api("POST", f"/schedules/{schedule}/feed", follower).json["token"]

    asked = set()
    # The second one of each host is the same.
    for event in events[::2]:
        values = {
            "event_id": event.id,
            "category_id": event.category_id,
            "org_id": event.org_id,
            "schedule_id": schedule,
            "number": "15122",
            "token": token,
        }
        for rule in app.url_map.iter_rules():
            if "GET" not in rule.methods or rule.endpoint.startswith(
                ("google", "static")
            ):
                continue
            path = re.sub(
                r"<(?:\w+:)?(\w+)>", lambda m: str(values.get(m[1], 1)), rule.rule
            )
            query = {
                "term": SECRET,
                "start": TODAY.isoformat(),
                "end": (TODAY + WEEK).isoformat(),
                "course_id": event.org_id,
                "minutes": 60,
            }
            for user in (None, follower, SITE_ADMIN):
                headers = bearer(**user) if user else {}
                response = client.get(path, query_string=query, headers=headers)
                assert response.status_code < 500, rule.rule
                if response.status_code == 200:
                    asked.add(rule.endpoint)
                # Site admins can edit every event.
                is_own = rule.endpoint.startswith("events.get_event")
                if not (is_own and user is SITE_ADMIN):
                    assert SECRET not in response.text, rule.rule
    assert {
        "calendar_bp.get_calendar",
        "calendar_bp.get_campus_calendar",
        "campus.campus_week",
        "campus.next_events",
        "campus.event_crowds",
        "campus.clubs",
        "campus.course",
        "feeds.get_feed",
        "organizations.get_summary",
        "search.search",
    } <= asked


def test_those_same_lists_have_it_when_it_is_listed(client, db, unlisted):
    """Or the test above would find nothing for another reason."""
    club = db.get(Event, unlisted[0]).org_id
    days = f"start={TODAY}&end={TODAY + WEEK}"
    paths = (
        f"/calendar/campus?{days}",
        "/events/campus",
        "/events/next",
        "/clubs",
        "/search",
        f"/organizations/{club}/summary",
        "/courses/15122",
    )
    for listed in (False, True):
        db.query(Event).update({"is_listed": listed})
        db.commit()
        for path in paths:
            assert (SECRET in client.get(f"/api{path}").text) is listed, path


def test_the_page_of_a_club_tells_its_people_how_many_go(api, hosted, go, world, db):
    """One person going is too few to say to others, and a way to know who."""
    title = "Dinner"
    event_id = hosted(org_id=world["org1"], title=title, guest_list=True, spots=1)
    scoped = db.get(Admin, (world["carol"], world["org1"]))
    scoped.category_id = world["cat1b"]
    db.commit()
    go(ALICE, event_id, guest_list=True)
    go(CAROL, event_id, guest_list=True)

    def people(user):
        page = api("GET", f"/organizations/{world['org1']}/summary", user).json
        [series] = [s for s in page["upcoming"] if s["title"] == title]
        return series.get("people"), page["followers"]

    full = {"going": 1, "waiting": 1, "spots": 1, "is_listed": True}
    assert people(BOB) == (full, 0)
    assert people(CAROL) == (None, 0)
    assert people(ALICE) == people(SITE_ADMIN) == (None, None)


def test_who_goes_or_hosts_has_an_unlisted_event(
    api, client, db, hosted, go, sessions, world, going_of
):
    first, second = (
        hosted(org_id=world["org1"], is_listed=False, title=title, **more)
        for title, more in (("One", {}), ("Two", {"guest_list": True, "spots": 1}))
    )
    day = SOON.isoformat()
    # Bob runs the club, Carol only another part of it.
    scoped = db.get(Admin, (world["carol"], world["org1"]))
    scoped.category_id = world["cat1b"]
    db.commit()
    assert sessions(first, BOB) == {day: (True, False)}
    assert sessions(first, CAROL) == sessions(first, ALICE) == {}
    names = api("GET", f"/organizations/{world['org1']}/summary", BOB).text
    assert '"One"' in names

    keys = {id_: db.get(Event, id_).key for id_ in (first, second)}
    go(ALICE, first, key=keys[first])
    go(CAROL, second, key=keys[second], guest_list=True)
    go(ALICE, second, key=keys[second], guest_list=True)
    assert sessions(first, ALICE) == {day: (True, False)}
    assert sessions(second, ALICE) == {day: (False, True)}
    copies = google_copies(db, going_of(ALICE))
    assert copies.keys() == {str(first)}
    schedule = api("GET", "/schedule", ALICE).json["schedule_id"]
    token = api("POST", f"/schedules/{schedule}/feed", ALICE).json["token"]
    assert "SUMMARY:One" in client.get(f"/api/feeds/{token}.ics").text


def test_an_unlisted_event_needs_its_link(api, db, hosted, go, edit):
    """Its number alone says nothing, also once it is canceled. Whoever goes, holds it or is asked to does not need the key."""
    event_id = hosted(user=BOB, is_listed=False, title=SECRET)
    key = db.get(Event, event_id).key

    def seen(user=None, with_key=""):
        query = f"?key={with_key}" if with_key else ""
        page = api("GET", f"/events/{event_id}/page{query}", user)
        assert (SECRET in page.text) is (page.status_code == 200)
        return page.status_code == 200

    assert not seen() and not seen(ALICE) and not seen(with_key="x")
    assert seen(with_key=key) and seen(BOB)
    assert api("GET", f"/events/{event_id}", ALICE).status_code == 404
    assert go(ALICE, event_id).status_code == 404

    api("PUT", f"/events/{event_id}/host", BOB, andrew_id="carol")
    assert seen(CAROL)
    api("DELETE", f"/events/{event_id}/host", BOB)
    assert not seen(CAROL)
    assert go(ALICE, event_id, key=key).status_code == 204
    assert seen(ALICE)

    # Listed for a while, it needs no key, and then the same one again.
    edit(event_id, is_listed=True)
    assert seen()
    edit(event_id, is_listed=False)
    assert not seen() and seen(with_key=key)

    api("DELETE", f"/events/{event_id}", BOB)
    assert not seen() and not seen(CAROL)
    assert seen(with_key=key) and seen(ALICE) and seen(BOB)


def test_a_title_does_not_lead_to_an_unlisted_date(hosted, go, page, sessions, edit):
    listed = [hosted(start=at(SOON + n * WEEK)) for n in range(3)]
    hidden = hosted(start=at(SOON + 3 * WEEK), is_listed=False)
    assert [d["event_id"] for d in page(listed[0])["next_dates"]] == listed
    assert [d["event_id"] for d in page(hidden, user=BOB)["next_dates"]] == [hidden]
    assert page(hidden, user=BOB)["repeats"] is None
    go(ALICE, listed[0])
    assert sessions(hidden, ALICE) == {}

    # Who already goes to a date that is taken off the lists still does.
    assert edit(listed[2], is_listed=False).status_code == 200
    day = (SOON + 2 * WEEK).isoformat()
    assert sessions(listed[2], ALICE) == {day: (True, False)}
    assert sessions(listed[2], CAROL) == {}
