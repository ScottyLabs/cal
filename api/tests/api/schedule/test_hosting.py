"""Events that people host, their guest lists and their pages."""

from datetime import date, datetime, time, timedelta

import pytest

from app.models.models import (
    Admin,
    Category,
    Event,
    GoingDate,
    GoingTitle,
    Organization,
    UserSavedEvent,
)
from app.utils.date import DEFAULT_TZ

from ...pictures import jpeg
from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN

TODAY = datetime.now(DEFAULT_TZ).date()
WEEK = timedelta(weeks=1)
# In every week, so that a series that starts then has dates before and after today.
FIRST = TODAY - 2 * WEEK + timedelta(days=1)


def at(day: date, hour=18, minute=0):
    return datetime.combine(day, time(hour, minute), DEFAULT_TZ)


def student(n: int):
    return {"sub": f"sub-{n}", "email": f"student{n}@andrew.cmu.edu"}


@pytest.fixture
def api(client, bearer):
    def call(method, path, user=None, **json):
        return client.open(
            f"/api{path}",
            method=method,
            json=json or None,
            headers=bearer(**user) if user else {},
        )

    return call


@pytest.fixture
def host(api):
    """Adds an event through the API: tomorrow, under the person's own name."""

    def create(user=BOB, start=None, weekly=False, **fields):
        start = start or at(TODAY + timedelta(days=1))
        return api(
            "POST",
            "/events",
            user,
            **{
                "title": "Board games",
                "location": "Tepper 1300",
                "start_datetime": start.isoformat(),
                "end_datetime": (start + timedelta(hours=1)).isoformat(),
                "event_timezone": "America/New_York",
                "repeats": {"frequency": "WEEKLY", "count": 6} if weekly else None,
                **fields,
            },
        )

    return create


@pytest.fixture
def hosted(host):
    def create(**fields):
        response = host(**fields)
        assert response.status_code == 201, response.get_json()
        return response.get_json()["event_id"]

    return create


@pytest.fixture
def go(api):
    """Everyone has a schedule of their own, made the first time."""
    ready = set()

    def put(user, event_id, day=None, going=True, **change):
        if user["sub"] not in ready:
            api("GET", "/schedule", user)
            ready.add(user["sub"])
        if day:
            change["day"] = day.isoformat()
        return api(
            "PUT",
            "/calendar/going",
            user,
            changes=[{"event_id": event_id, "going": going, **change}],
        )

    return put


@pytest.fixture
def page(api):
    def get(event_id, day=None, user=None):
        query = f"?day={day}" if day else ""
        response = api("GET", f"/events/{event_id}/page{query}", user)
        assert response.status_code == 200, response.get_json()
        return response.get_json()

    return get


@pytest.fixture
def edit(api):
    def patch(event_id, user=BOB, **fields):
        return api("PATCH", f"/events/{event_id}", user, **fields)

    return patch


# --- Under your own name ---


def test_two_people_with_one_name_are_two_hosts(hosted, page, db):
    bobs, bobs_other, alices = (
        page(hosted(user=user, title=title))["host"]
        for user, title in ((BOB, "Chess"), (BOB, "Go"), (ALICE, "Chess"))
    )

    assert bobs["name"] == alices["name"] == "Test User"
    assert bobs["kind"] == "person"
    assert bobs == bobs_other
    assert bobs["id"] != alices["id"]
    assert db.query(Category).filter_by(org_id=bobs["id"]).count() == 1


def test_people_are_in_no_list_of_hosts_but_their_events_are_found(
    api, hosted, page, calendar, org_factory, alice
):
    club = org_factory(name="Test User Club", type="CLUB")
    event_id = hosted(user=student(0))
    assert page(event_id)["host"]["kind"] == "person"

    assert [c["id"] for c in api("GET", "/clubs").json] == [club.id]
    assert api("GET", "/courses/names").json == []
    found = api("GET", "/search").json
    assert [c["id"] for c in found["hosts"]] == [club.id]
    assert [e["id"] for e in found["events"]] == [event_id]
    assert [(s["host"], s["kind"]) for s in calendar(None)] == [("Test User", "event")]
    # Nor does hosting make someone a manager.
    assert api("GET", "/me/categories", student(0)).json == []
    assert api("GET", "/me/organizations", student(0)).json == []


def test_only_you_can_host_under_your_name(host, hosted, page, world):
    person = page(hosted())["host"]["id"]

    assert host(user=ALICE, org_id=person).status_code == 403
    assert host(user=ALICE, org_id=world["org1"]).status_code == 403
    assert host(user=BOB, org_id=str(person), title="Chess").status_code == 201


def test_the_host_can_change_until_someone_goes(api, hosted, edit, go, page, world, db):
    event_id = hosted(weekly=True)

    def host():
        db.expire_all()
        event = db.get(Event, event_id)
        assert {date_.org_id for date_ in event.event_occurrences} == {event.org_id}
        movable = api("GET", f"/events/{event_id}", BOB).json["can_move"]
        return event.org_id == world["org1"], movable

    assert host() == (False, True)
    # Bob does not run this one.
    assert edit(event_id, org_id=world["org2"]).status_code == 403
    assert edit(event_id, org_id=world["org1"], title="Chess").status_code == 200
    assert host() == (True, True)
    assert page(event_id, user=BOB)["you"]["going"]
    assert edit(event_id, org_id=None).status_code == 200
    assert host() == (False, True)
    go(ALICE, event_id, FIRST + 3 * WEEK)
    assert host() == (False, False)
    assert edit(event_id, org_id=world["org1"]).status_code == 409


def test_the_host_hears_how_many_followers_have_it(api, host, world):
    schedule = api("GET", "/schedule", ALICE).json["schedule_id"]
    api("PUT", f"/schedules/{schedule}/organizations/{world['org1']}", ALICE)
    club = {"org_id": world["org1"]}
    made = [
        host(**fields).json["followers"]
        for fields in (club, {**club, "title": "B", "is_listed": False}, {"title": "C"})
    ]
    assert made == [1, 0, 0]


def test_the_form_knows_for_which_club_someone_hosted_last(api, hosted, world):
    def last():
        rows = api("GET", "/me/categories", BOB).json
        return {row["org_id"] for row in rows if row["is_last"]}

    hosted()
    assert last() == set()
    hosted(org_id=world["org1"], title="Chess")
    hosted(title="Dinner")
    assert last() == {world["org1"]}


def test_an_event_goes_into_the_first_category_that_its_host_may_use(hosted, world, db):
    scoped = db.get(Admin, (world["carol"], world["org1"]))
    scoped.category_id = world["cat1b"]
    db.commit()

    bobs = hosted(user=BOB, org_id=world["org1"])
    carols = hosted(user=CAROL, org_id=world["org1"], title="Other")

    assert db.get(Event, bobs).category_id == world["cat1"]
    assert db.get(Event, carols).category_id == world["cat1b"]


@pytest.mark.parametrize("path", ["calendars", "calendars/preview"])
def test_a_person_cannot_import_a_calendar(api, hosted, db, path):
    event = db.get(Event, hosted())
    response = api(
        "POST",
        f"/organizations/{event.org_id}/{path}",
        BOB,
        url="https://x.test/a.ics",
        category_id=event.category_id,
    )
    assert response.status_code == 403


@pytest.mark.parametrize(
    "fields",
    [
        {"title": "x" * 201},
        {"title": ["x"]},
        {"title": "  "},
        {"title": "Half of an emoji: \ud83d"},
        {"end_datetime": "2099-01-01T00:00:00Z"},
        {"repeats": {"frequency": "WEEKLY", "until": "0001-01-01"}},
        {
            "end_datetime": at(TODAY + 2 * WEEK).isoformat(),
            "repeats": {"frequency": "WEEKLY", "count": 2},
        },
        {"description": "x" * 5001},
        {"location": None},
        {"guest_list": "yes"},
        {"guest_list": True, "spots": 0},
        {"guest_list": True, "spots": 2001},
        {"guest_list": True, "spots": "ten"},
        {"spots": 10},
        {"signup_closes": "2027-01-01T00:00:00Z"},
        {"guest_list": True, "signup_closes": "soon"},
        {"guest_list": True, "signup_closes": "1000-01-01T00:00:00Z"},
        {"guest_list": True, "signup_url": "https://x.test"},
        {"signup_url": "javascript:alert(1)"},
        {"signup_url": "https://x.test/" + "x" * 500},
        {"questions": [{"id": "a", "text": "Food?"}]},
        {"guest_list": True, "questions": [{"id": "a", "text": " "}]},
        {"guest_list": True, "questions": [{"id": "a", "text": "x" * 101}]},
        {"guest_list": True, "questions": [{"id": "a", "text": "x"}] * 2},
        {
            "guest_list": True,
            "questions": [{"id": str(n), "text": "x"} for n in range(4)],
        },
        {
            "guest_list": True,
            "questions": [{"id": "a", "text": "x", "choices": list("123456789")}],
        },
        {"is_listed": "no"},
        {"poster": 32},
        # Browsers do not know it.
        {"event_timezone": "posixrules"},
        {"repeats": {"frequency": "DAILY", "count": 10**7}},
        {
            "start_datetime": "1000-01-01T00:00:00Z",
            "repeats": {"frequency": "DAILY"},
        },
    ],
)
def test_nothing_is_made_of_an_event_that_cannot_be(host, fields, db):
    assert host(**fields).status_code == 400
    assert db.query(Organization).count() == db.query(Event).count() == 0


def test_only_the_host_edits_and_deletes(api, hosted, edit, page):
    event_id = hosted()

    assert edit(event_id, ALICE, title="Mine now").status_code == 403
    assert api("DELETE", f"/events/{event_id}", ALICE).status_code == 403

    assert edit(event_id, title="Chess", guest_list=True).status_code == 200
    assert (page(event_id)["title"], page(event_id)["guest_list"]) == ("Chess", True)
    assert edit(event_id, poster=7).status_code == 200
    assert page(event_id)["poster"] == 7
    assert edit(event_id, poster=None).status_code == 200
    assert page(event_id)["poster"] is None
    assert api("DELETE", f"/events/{event_id}", BOB).status_code == 204
    assert api("GET", f"/events/{event_id}/page").status_code == 404


def test_a_host_is_at_their_own_event(api, hosted, page):
    event_id = hosted()
    tomorrow = TODAY + timedelta(days=1)

    def calendar(user):
        days = f"start={tomorrow}&end={tomorrow + timedelta(days=1)}"
        found = api("GET", f"/calendar?{days}", user).get_json()
        return [
            session["going"] for session in found if session["event_id"] == event_id
        ]

    assert calendar(BOB) == [True]
    assert calendar(ALICE) == [False]
    # Nobody else is told, and a guest list can still be added.
    assert page(event_id)["going"] in (0, None)
    assert api("PATCH", f"/events/{event_id}", BOB, guest_list=True).status_code == 200


def test_a_series_cannot_be_moved_to_long_ago(hosted, edit):
    event_id = hosted(weekly=True)
    assert edit(event_id, start_datetime="1000-01-01T00:00:00Z").status_code == 400


def test_an_edit_cannot_write_what_an_import_does(edit, hosted, db):
    event_id = hosted()
    changes = {"ical_uid": "x", "source_url": "https://x.test", "kind": "class"}
    assert edit(event_id, title="Chess", **changes).status_code == 200
    db.expire_all()
    event = db.get(Event, event_id)
    assert (event.ical_uid, event.source_url, event.kind) == (None, None, "event")


# --- Guest lists ---


def test_only_the_people_who_run_the_host_see_who_signed_up(api, hosted, go, world):
    event_id = hosted(org_id=world["org1"], category_id=world["cat1b"], guest_list=True)
    assert go(ALICE, event_id, guest_list=True).status_code == 204

    def status(user):
        return api("GET", f"/events/{event_id}/guests", user).status_code

    assert status(None) == 401
    # She goes herself. Carol has another category of the club.
    assert status(ALICE) == status(CAROL) == status(SITE_ADMIN) == 403
    guests = api("GET", f"/events/{event_id}/guests", BOB).json
    assert guests == {
        "day": (TODAY + timedelta(days=1)).isoformat(),
        "has_email": False,
        "questions": [],
        "guests": [
            {
                "id": world["alice"],
                "name": "alice",
                "email": ALICE["email"],
                "waiting": False,
                "answers": [],
                "here": None,
            }
        ],
    }


def test_nobody_signs_up_without_being_told(hosted, go, db):
    event_id = hosted(guest_list=True)

    assert go(ALICE, event_id).status_code == 409
    assert db.query(UserSavedEvent).count() == 0
    assert go(ALICE, event_id, guest_list=True).status_code == 204
    assert go(ALICE, event_id, going=False).status_code == 204


def test_a_weekly_event_has_guests_by_date(api, hosted, go):
    event_id = hosted(start=at(FIRST), weekly=True, guest_list=True)
    this, following = FIRST + 2 * WEEK, FIRST + 3 * WEEK
    always, once, skips = (student(n) for n in range(3))
    go(always, event_id, guest_list=True)
    go(once, event_id, this, guest_list=True)
    go(skips, event_id, guest_list=True)
    go(skips, event_id, this, going=False)

    def guests(day):
        query = f"?day={day}" if day else ""
        found = api("GET", f"/events/{event_id}/guests{query}", BOB).json["guests"]
        return [guest["email"][:8] for guest in found]

    assert guests(this) == guests(None) == ["student0", "student1"]
    assert guests(following) == ["student0", "student2"]
    not_then = f"/events/{event_id}/guests?day={this + timedelta(days=1)}"
    assert api("GET", not_then, BOB).status_code == 404


@pytest.mark.parametrize("weekly, every", [(True, True), (True, False), (False, True)])
def test_a_guest_list_starts_before_anyone_goes(
    api, hosted, edit, go, page, weekly, every
):
    event_id = hosted(start=at(FIRST + 2 * WEEK), weekly=weekly)
    go(ALICE, event_id, None if every else FIRST + 2 * WEEK)

    assert edit(event_id, guest_list=True, title="Chess").status_code == 409
    assert (page(event_id)["guest_list"], page(event_id)["title"]) == (
        False,
        "Board games",
    )

    go(ALICE, event_id, None if every else FIRST + 2 * WEEK, going=False)
    assert edit(event_id, guest_list=True).status_code == 200


def test_a_guest_list_can_always_end(api, hosted, edit, go):
    event_id = hosted(guest_list=True)
    go(ALICE, event_id, guest_list=True)

    assert edit(event_id, title="Chess", guest_list=True).status_code == 200
    assert edit(event_id, guest_list=False).status_code == 200
    assert api("GET", f"/events/{event_id}/guests", BOB).status_code == 404
    # She may have been told, but whoever came since was not.
    assert edit(event_id, guest_list=True).status_code == 409


def test_going_to_every_meeting_with_a_title_signs_up_for_none(
    api, hosted, edit, go, page
):
    days = [TODAY + timedelta(days=1) + n * WEEK for n in range(3)]
    first, second, _ = (hosted(start=at(day)) for day in days)
    go(ALICE, first)
    assert page(second, user=ALICE)["you"] == {
        "going": True,
        "every": True,
        "waiting": None,
        "hosting": False,
        "answers": None,
        "here": None,
    }
    assert edit(second, guest_list=True).status_code == 409

    listed = hosted(start=at(days[2] + WEEK), guest_list=True)

    assert api("GET", f"/events/{listed}/guests", BOB).json["guests"] == []
    assert page(listed, user=ALICE)["you"] == {
        "going": False,
        "every": False,
        "waiting": None,
        "hosting": False,
        "answers": None,
        "here": None,
    }
    assert page(listed)["repeats"] is None
    # Leaving that one is not leaving the others.
    go(ALICE, listed, guest_list=True)
    go(ALICE, listed, going=False)
    assert page(second, user=ALICE)["you"]["going"]


def test_a_class_has_no_guest_list(add_course, edit, db, world):
    section = db.query(Event).filter_by(org_id=add_course("A").id).one()
    db.add(Admin(user_id=world["bob"], org_id=section.org_id, role="admin"))
    db.commit()
    assert edit(section.id, guest_list=True).status_code == 400


# --- The page ---


def test_anyone_can_read_a_page_and_it_says_only_this(hosted, page, world):
    event_id = hosted(
        org_id=world["org1"],
        category_id=world["cat1"],
        description="Bring one",
    )
    start = at(TODAY + timedelta(days=1))
    day = {
        "event_id": event_id,
        "key": None,
        "day": start.date().isoformat(),
        "start": start.isoformat(),
        "end": (start + timedelta(hours=1)).isoformat(),
        "location": "Tepper 1300",
        "place_in_text": None,
        "moved_from": None,
        "moved_message": None,
    }

    body = page(event_id)

    for date_ in (body["date"], *body["next_dates"]):
        for key in ("start", "end"):
            moment = datetime.fromisoformat(date_[key])
            date_[key] = moment.astimezone(DEFAULT_TZ).isoformat()
    # To keep it without an account.
    assert body.pop("google_url").startswith("https://calendar.google.com/")
    assert body == {
        "id": event_id,
        "key": None,
        "title": "Board games",
        "description": "Bring one",
        "audience": None,
        "topics": [],
        "host": {
            "id": world["org1"],
            "name": "Org One",
            "logo": None,
            "kind": "club",
            "course_number": None,
        },
        "cohost": None,
        "managed_by": ["Org One"],
        "asked": None,
        "also_at": None,
        "source_url": None,
        "has_meeting": False,
        "meeting_url": None,
        "is_linked": False,
        "all_day": False,
        "timezone": "America/New_York",
        "repeats": None,
        "date": day,
        "next_dates": [day],
        "guest_list": False,
        "spots": None,
        "taken": None,
        "waiting": 0,
        "signup_closes": None,
        "signup_url": None,
        "questions": [],
        "is_listed": True,
        "poster": None,
        "picture": None,
        "going": None,
        "first_time": None,
        "you": None,
        "can_edit": False,
        "past_dates": [],
        "tells": None,
        "is_cohost": False,
        "messages": [],
    }


def test_only_who_goes_or_hosts_sees_the_link_of_a_meeting(db, hosted, go, page, world):
    event_id = hosted(org_id=world["org1"])
    db.get(Event, event_id).meeting_url = "https://cmu.zoom.us/j/1"
    db.commit()
    go(CAROL, event_id)
    seen = [
        page(event_id, user=user)["meeting_url"] for user in (None, ALICE, SITE_ADMIN)
    ]
    assert seen == [None] * 3 and page(event_id)["has_meeting"]
    assert page(event_id, user=CAROL)["meeting_url"] == "https://cmu.zoom.us/j/1"
    assert page(event_id, user=BOB)["meeting_url"] == "https://cmu.zoom.us/j/1"


def test_anyone_can_keep_a_date_but_not_the_link_of_its_meeting(
    client, db, hosted, page, world
):
    event_id = hosted(org_id=world["org1"])
    event = db.get(Event, event_id)
    event.meeting_url = "https://cmu.zoom.us/j/1"
    db.commit()

    def file(key=None):
        query = {"key": key} if key else {}
        path = f"/api/events/{event_id}/calendar.ics"
        return client.get(path, query_string=query)

    for user in (None, ALICE):
        assert "zoom" not in page(event_id, user=user)["google_url"]
    text = file().get_data(as_text=True)
    assert "SUMMARY:Board games" in text and "zoom" not in text

    event.is_listed = False
    db.commit()
    assert file().status_code == 404
    assert file(event.link_key).status_code == 200


def test_a_weekly_page_is_about_the_next_date_or_the_chosen_one(api, hosted, page):
    event_id = hosted(start=at(FIRST), weekly=True)
    coming = [(FIRST + n * WEEK).isoformat() for n in range(2, 6)]

    body = page(event_id)
    assert body["repeats"] == "weekly"
    assert body["date"]["day"] == coming[0]
    assert [d["day"] for d in body["next_dates"]] == coming
    assert page(event_id, coming[2])["date"]["day"] == coming[2]
    assert page(event_id, FIRST)["date"]["day"] == FIRST.isoformat()

    def status(day):
        return api("GET", f"/events/{event_id}/page?day={day}").status_code

    assert status(FIRST - WEEK) == 404
    assert status("tomorrow") == 400


def test_dates_of_a_meeting_posted_one_by_one_are_together(hosted, page):
    days = [TODAY + timedelta(days=1) + n * WEEK for n in range(10)]
    ids = [hosted(start=at(day)) for day in days]

    body = page(ids[1])

    assert body["repeats"] == "weekly"
    assert body["date"]["event_id"] == ids[1]
    assert [d["event_id"] for d in body["next_dates"]] == ids


def test_an_old_link_to_an_event_that_moved_shows_it(hosted, edit, page):
    event_id = hosted()
    start = at(TODAY + timedelta(days=5))
    edit(
        event_id,
        start_datetime=start.isoformat(),
        end_datetime=(start + timedelta(hours=1)).isoformat(),
    )
    old = TODAY + timedelta(days=1)
    assert page(event_id, old)["date"]["day"] == start.date().isoformat()


def test_days_are_those_of_pittsburgh(api, hosted, go, page):
    late = hosted(start=at(FIRST, 23, 30), weekly=True, guest_list=True)
    early = hosted(start=at(FIRST, 0, 0), weekly=True, guest_list=True, title="Early")
    day = FIRST + 2 * WEEK

    for event_id in (late, early):
        go(ALICE, event_id, day, guest_list=True)
        body = page(event_id, day, ALICE)
        assert body["date"]["day"] == day.isoformat()
        assert body["you"] == {
            "going": True,
            "every": False,
            "waiting": None,
            "hosting": False,
            "answers": None,
            "here": None,
        }
        found = api("GET", f"/events/{event_id}/guests?day={day}", BOB).json
        assert len(found["guests"]) == 1


def test_counts_of_one_or_two_people_are_only_for_the_host(hosted, go, page):
    event_id = hosted()

    def counts(user=None):
        body = page(event_id, user=user)
        return body["going"], body["first_time"]

    go(student(0), event_id)
    go(student(1), event_id)
    assert counts() == counts(student(0)) == (None, None)
    assert counts(BOB) == (2, 2)

    go(student(2), event_id)
    assert counts() == (3, 3)


def test_first_time_is_who_went_to_nothing_of_the_host_before(
    hosted, go, page, db, world
):
    weekly = hosted(start=at(FIRST), weekly=True, org_id=world["org1"])
    other = hosted(start=at(FIRST), title="Gala", org_id=world["org1"])
    elsewhere = hosted(start=at(FIRST), title="Gala")
    this = FIRST + 2 * WEEK

    def counts(day=this):
        body = page(weekly, day, BOB)
        return body["going"], body["first_time"]

    # Starting now is not having been there in the weeks before.
    go(student(0), weekly)
    assert counts() == (1, 1)
    assert counts(this + WEEK) == (1, 0)

    go(student(1), weekly, FIRST)
    go(student(1), weekly, this)
    go(student(2), other, FIRST)
    db.query(UserSavedEvent).filter_by(event_id=other).update({"saved_at": at(FIRST)})
    db.commit()
    go(student(2), weekly, this)
    go(student(3), elsewhere, FIRST)
    go(student(3), weekly, this)
    assert counts() == (4, 2)

    # Every week from now on, except this one.
    go(student(4), weekly)
    go(student(4), weekly, this, going=False)
    assert counts(this + WEEK) == (2, 1)

    # Going every week does not forget the week that led to it.
    go(student(1), weekly)
    assert counts() == (4, 2)


def test_who_skipped_a_date_that_then_moved_was_not_there(hosted, go, page, edit, db):
    hosted(start=at(FIRST), weekly=True, title="Another series")
    skipped, this = (hosted(start=at(FIRST + n * WEEK)) for n in (0, 2))
    go(ALICE, this)
    go(ALICE, skipped, FIRST, going=False)
    db.query(GoingTitle).update({"saved_at": at(FIRST - WEEK)})
    db.commit()
    assert page(this, user=BOB)["first_time"] == 1

    moved = at(FIRST - timedelta(days=1))
    edit(
        skipped,
        start_datetime=moved.isoformat(),
        end_datetime=(moved + timedelta(hours=1)).isoformat(),
    )

    assert page(this, user=BOB)["first_time"] == 1


def test_leaving_a_meeting_keeps_only_the_dates_that_are_over(hosted, go, db):
    weekly = hosted(start=at(FIRST), weekly=True)
    go(ALICE, weekly, FIRST)
    go(ALICE, weekly, FIRST + 2 * WEEK)

    go(ALICE, weekly, going=False)

    assert [row.day for row in db.query(GoingDate)] == [FIRST]


def test_a_class_section_has_the_page_of_its_course(add_course, page, db):
    course = add_course("A")
    section = db.query(Event).filter_by(org_id=course.id).one()
    assert page(section.id) == {"class_of": "15-122"}


def test_office_hours_name_the_course(
    api, db, add_course, event_factory, occurrence_factory, page
):
    course = add_course("A")
    event = event_factory(org=course, title="Office hours")
    occurrence_factory(event.id, at(TODAY + timedelta(days=1)))
    db.commit()
    host = page(event.id)["host"]
    assert (host["kind"], host["course_number"]) == ("course", "15-122")
    # Its classes are not among its events.
    summary = api("GET", f"/organizations/{course.id}/summary").json
    assert [series["title"] for series in summary["upcoming"]] == ["Office hours"]


# --- Posters ---

JPEG = jpeg()


@pytest.fixture
def upload(client, bearer):
    def put(event_id, user=BOB, body=JPEG, paper="1b3a2f"):
        path = f"/api/events/{event_id}/picture?paper={paper}"
        return client.put(path, data=body, headers=bearer(**user))

    return put


def test_a_poster_of_ones_own(client, api, hosted, page, upload):
    event_id = hosted()
    picture = upload(event_id).get_json()["picture"]
    assert page(event_id)["picture"] == picture
    assert picture.startswith(f"{event_id}/1b3a2f-")

    response = client.get(f"/api/pictures/{picture}")
    assert (response.data, response.mimetype) == (JPEG, "image/jpeg")
    assert "max-age=31536000" in response.headers["Cache-Control"]

    # Another one has another address, so nobody sees the old one.
    assert upload(event_id).get_json()["picture"] != picture
    assert client.get(f"/api/pictures/{picture}").status_code == 404

    assert api("DELETE", f"/events/{event_id}/picture", BOB).status_code == 204
    assert page(event_id)["picture"] is None


def test_only_the_host_changes_the_poster(hosted, upload):
    event_id = hosted()
    assert upload(event_id, ALICE).status_code == 403
    assert upload(event_id, body=b"<svg onload=alert(1)>").status_code == 400
    assert upload(event_id, paper="red;x").status_code == 400
    assert upload(event_id, body=JPEG + b"0" * 800_000).status_code == 413


@pytest.mark.parametrize(
    ("body", "status"),
    [
        (jpeg(2000, 2000), 200),
        (jpeg(2001, 10), 400),
        (jpeg(10, 65000), 400),
        (jpeg(0, 0), 400),
        # What another program reads in it can be the other one.
        (jpeg(text=jpeg(9000, 9000)), 200),
        (jpeg()[:-2] + jpeg(9000, 9000)[2:], 400),
        (jpeg()[:12], 400),
    ],
)
def test_a_picture_is_not_too_large_to_draw(hosted, upload, body, status):
    """A few kilobytes can be a picture that takes all the memory of whoever opens it."""
    assert upload(hosted(), body=body).status_code == status


# --- Moved ---


def test_who_goes_sees_that_it_moved(api, hosted, go, page):
    start = at(TODAY + timedelta(days=3))
    event_id = hosted(start=start)

    def move(to):
        times = {
            "start_datetime": to.isoformat(),
            "end_datetime": (to + timedelta(hours=1)).isoformat(),
        }
        assert api("PATCH", f"/events/{event_id}", BOB, **times).status_code == 200
        return page(event_id)["date"]["moved_from"]

    # Nobody was told of the first time.
    assert move(start + timedelta(hours=1)) is None
    go(ALICE, event_id)
    told = start + timedelta(hours=1)
    assert datetime.fromisoformat(move(start + timedelta(hours=2))) == told
    # It says the time that people knew, not the one in between.
    assert datetime.fromisoformat(move(start + timedelta(days=1))) == told
    assert move(told) is None


def test_a_series_that_moves_says_so_for_the_next_dates(api, hosted, go):
    event_id = hosted(weekly=True)
    go(ALICE, event_id)
    start = at(TODAY + timedelta(days=1), 19)
    times = {
        "start_datetime": start.isoformat(),
        "end_datetime": (start + timedelta(hours=1)).isoformat(),
    }
    assert api("PATCH", f"/events/{event_id}", BOB, **times).status_code == 200
    found = api(
        "GET", f"/calendar?start={TODAY}&end={TODAY + 5 * WEEK}", ALICE
    ).get_json()
    marked = [s["moved_from"] is not None for s in found if s["event_id"] == event_id]
    assert marked[:2] == [True, True]
    assert not any(marked[2:])


def test_a_course_has_what_others_hold_for_it(db, client, hosted, api, bearer, world):
    course = Organization(unique_name="15-122 Principles", type="COURSE")
    db.add(course)
    db.commit()
    for title in ("15122 study group", "15-122 study group", "Quiz 15-122", "15-122"):
        hosted(user=ALICE, title=title)
    hosted(org_id=world["org1"], title="Review for 15-122")
    # Only the first one counts, and a room is no course.
    for title in ("15-213 or 15-122", "Party in 115-1220"):
        hosted(org_id=world["org1"], title=title)

    def held(user=None):
        response = api("GET", f"/organizations/{course.id}/summary", user)
        return [(s["title"], s["host"]["kind"]) for s in response.json["others"]]

    review = ("Review for 15-122", "club")
    assert held() == [review]
    mine = held(BOB)
    assert review in mine
    # One host has only a few of them.
    assert [kind for _, kind in mine].count("person") == 3


def test_someone_who_hosted_finds_their_own_events(api, hosted, world):
    def own():
        return api("GET", "/me", BOB).json["host_id"]

    hosted(org_id=world["org1"])
    assert own() is None
    event_id = hosted(title="Dinner")
    page = api("GET", f"/organizations/{own()}/summary", BOB).json
    assert [series["event_id"] for series in page["upcoming"]] == [event_id]
