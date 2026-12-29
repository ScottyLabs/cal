"""Changing or canceling one date of a series, or one and all later ones."""

# ruff: noqa: F401, F811

from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime

import pytest

from app.models.dates import WEEKDAYS
from app.models.models import (
    AcademicDate,
    Event,
    EventOverride,
    EventPicture,
    GoingDate,
    RecurrenceRule,
)
from app.services.save_events import Change, Listing, Repeats, sync
from app.utils.date import DEFAULT_TZ

from ..conftest import ALICE, BOB, CAROL, SITE_ADMIN
from .test_emails import folder, post, read, text_of, told
from .test_hosting import (
    TODAY,
    WEEK,
    api,
    at,
    edit,
    go,
    host,
    hosted,
    page,
)
from .test_signups import SOON, A, B, C, D, line, sessions, sign_up, times

# The six dates of a weekly event.
DATES = [SOON + n * WEEK for n in range(6)]


@pytest.fixture
def series(hosted):
    def create(**fields):
        return hosted(weekly=True, **fields)

    return create


@pytest.fixture
def change(edit):
    """One date, or that and all later ones."""

    def patch(event_id, day, only, status=200, **fields):
        dates = {"from": day.isoformat(), "only": only}
        response = edit(event_id, dates=dates, **fields)
        assert response.status_code == status, response.get_json()
        return response.get_json().get("id")

    return patch


@pytest.fixture
def cancel(api):
    def delete(event_id, day, only, **more):
        dates = {"from": day.isoformat(), "only": only}
        response = api("DELETE", f"/events/{event_id}", BOB, dates=dates, **more)
        assert response.status_code == 204, response.get_json()

    return delete


@pytest.fixture
def starts(page):
    """The dates to come, as "02-06 18:00"."""

    def get(event_id, day=None):
        return [
            f"{datetime.fromisoformat(d['start']).astimezone(DEFAULT_TZ):%m-%d %H:%M}"
            for d in page(event_id, day)["next_dates"]
            if d["event_id"] == event_id
        ]

    return get


def shown(*moments):
    return [f"{moment:%m-%d %H:%M}" for moment in moments]


@pytest.fixture
def crossed_out(api):
    def get(user, days=60):
        end = TODAY + timedelta(days=days)
        found = []
        for start in (TODAY, TODAY + timedelta(days=30)):
            until = min(end, start + timedelta(days=30))
            path = f"/calendar?start={start}&end={until}"
            found += [
                s["day"] for s in api("GET", path, user).json if s.get("canceled")
            ]
        return found

    return get


def isos(*days):
    return [day.isoformat() for day in days]


# --- Reading one date ---


def test_the_form_is_about_one_date(api, series, change):
    closes = at(SOON - timedelta(days=1), 12)
    event_id = series(guest_list=True, signup_closes=closes.isoformat())
    change(event_id, DATES[2], True, title="Finals", **times(at(DATES[2], 20)))

    def form(day=None):
        query = f"?day={day}" if day else ""
        return api("GET", f"/events/{event_id}{query}", BOB)

    body = form(DATES[2]).json
    assert body["title"] == "Finals"
    assert parsedate_to_datetime(body["start_datetime"]) == at(DATES[2], 20)
    # As if it was the first one: four are left, and sign-ups close as long before.
    assert body["recurrence_rule"]["count"] == 4
    left = at(DATES[2], 20) - parsedate_to_datetime(body["signup_closes"])
    assert left == at(SOON) - closes
    assert form().json["title"] == "Board games"
    assert form().json["recurrence_rule"]["count"] == 6
    assert form(SOON + timedelta(days=1)).status_code == 404


def test_a_date_with_another_name_has_the_poster_of_its_series(
    api, series, change, cancel, go, page
):
    """The number is the one in poster.test.ts of the web app."""
    event_id = series(title="Game Night")
    go(ALICE, event_id)
    change(event_id, DATES[1], True, title="Finals")

    query = f"start={DATES[0]}&end={DATES[1] + timedelta(days=1)}"
    dates = [s["poster"] for s in api("GET", f"/calendar?{query}", ALICE).json]
    assert dates == [None, 17]
    assert api("GET", f"/events/{event_id}?day={DATES[1]}", BOB).json["poster"] == 17
    assert [page(event_id, day)["poster"] for day in DATES[:2]] == [None, 17]
    cancel(event_id, DATES[1], only=True)
    assert page(event_id, DATES[1])["poster"] == 17


def test_it_says_how_many_people_would_hear_of_it(api, series, go, sign_up):
    event_id = series(guest_list=True, spots=1)
    sign_up(event_id, A, B, day=DATES[1])
    sign_up(event_id, C, day=DATES[3])
    sign_up(event_id, A, BOB, day=DATES[4])

    def tells(day):
        told = api("GET", f"/events/{event_id}?day={day}", BOB).json["tells"]
        page = f"/events/{event_id}/page?day={day}"
        assert api("GET", page, BOB).json["tells"] == told
        assert api("GET", page, A).json["tells"] is None
        return told

    # Who waits too, each person once, and not the host who asks.
    assert tells(DATES[0]) == {"date": 0, "later": 3}
    assert tells(DATES[1]) == {"date": 2, "later": 3}
    assert tells(DATES[2]) == {"date": 0, "later": 2}
    assert tells(DATES[4]) == {"date": 1, "later": 1}
    assert api("GET", f"/events/{event_id}?day={DATES[1]}", A).status_code == 403


# --- Only one ---


def test_one_date_is_different(series, change, starts, page):
    event_id = series(description="Bring a game")
    more = {"title": "Finals", "location": "DH 1212", "description": ""}
    assert change(event_id, DATES[1], True, **more, **times(at(DATES[1], 20))) == (
        event_id
    )

    usual = [at(day) for day in DATES]
    assert starts(event_id) == shown(usual[0], at(DATES[1], 20), *usual[2:])
    one, other = page(event_id, DATES[1]), page(event_id, DATES[2])
    assert (one["title"], one["date"]["location"]) == ("Finals", "DH 1212")
    assert not one["description"]
    assert (other["title"], other["description"]) == ("Board games", "Bring a game")


def test_a_date_that_is_as_usual_again_is_no_exception(db, series, change):
    event_id = series()
    change(event_id, DATES[1], True, location="DH 1212", **times(at(DATES[1], 20)))
    change(event_id, DATES[1], True, **times(at(DATES[1])))
    [left] = db.query(EventOverride)
    assert (left.new_start, left.new_end, left.new_location) == (None, None, "DH 1212")


def test_a_longer_date_keeps_its_start(series, change, page):
    event_id = series()
    change(event_id, DATES[1], True, **times(at(DATES[1], 20)))
    end = at(DATES[1], 23).isoformat()
    change(event_id, DATES[1], True, end_datetime=end)
    date_ = page(event_id, DATES[1])["date"]
    assert datetime.fromisoformat(date_["start"]) == at(DATES[1], 20)
    assert datetime.fromisoformat(date_["end"]) == at(DATES[1], 23)


# Before the next date, and after it.
@pytest.mark.parametrize("days", [1, 10])
def test_people_follow_one_date_to_another_day(
    series, change, go, sessions, page, days
):
    event_id = series()
    go(ALICE, event_id)
    go(CAROL, event_id, DATES[1])
    to = DATES[1] + timedelta(days=days)
    change(event_id, DATES[1], True, message="No room", **times(at(to)))

    left = {d for d in DATES if d != DATES[1]}
    assert sessions(event_id, ALICE).keys() == set(isos(*left, to))
    assert all(going for going, _ in sessions(event_id, ALICE).values())
    assert [d for d, (yes, _) in sessions(event_id, CAROL).items() if yes] == isos(to)
    date_ = page(event_id, to)["date"]
    assert datetime.fromisoformat(date_["moved_from"]) == at(DATES[1])
    # What the host said about it is only for those who go.
    assert date_["moved_message"] is None
    assert page(event_id, to, CAROL)["date"]["moved_message"] == "No room"


@pytest.mark.parametrize(
    "fields",
    [
        {"guest_list": True},
        {"repeats": None},
        {"is_all_day": True},
    ],
)
def test_what_is_the_same_on_every_date(edit, series, fields):
    dates = {"from": DATES[1].isoformat(), "only": True}
    response = edit(series(), dates=dates, title="Finals", **fields)
    assert response.status_code == 400
    assert "can differ by date" in response.json["error"]


def test_what_is_sent_back_unchanged_is_fine(series, change):
    same = {"guest_list": False, "is_listed": True, "location": "Tepper 1300"}
    change(series(), DATES[1], True, title="Finals", **same)


def test_there_is_one_date_a_day(series, change):
    change(series(), DATES[1], True, status=409, **times(at(DATES[2], 10)))


@pytest.mark.parametrize(
    "dates, status",
    [
        ({"from": SOON.isoformat()}, 400),
        ({"from": "soon", "only": True}, 400),
        ("all", 400),
        ({"from": (SOON + timedelta(days=1)).isoformat(), "only": True}, 404),
    ],
)
def test_dates_that_make_no_sense(edit, series, dates, status):
    assert edit(series(), dates=dates, title="X").status_code == status


def test_a_date_in_the_hour_that_the_clock_has_twice(hosted, cancel, starts):
    nights = (SOON + WEEK + timedelta(days=n) for n in range(370))
    # The one that is longer than a day.
    night = next(d for d in nights if at(d, 0).utcoffset() > at(d, 12).utcoffset())
    days = [at(night + n * WEEK, 1, 30) for n in (-1, 0, 1)]
    event_id = hosted(start=days[0], repeats={"frequency": "WEEKLY", "count": 3})
    cancel(event_id, night, True)
    assert starts(event_id) == shown(days[0], days[2])


def test_an_event_with_one_date_is_changed_as_a_whole(edit, hosted, page, api):
    event_id = hosted()
    dates = {"from": SOON.isoformat(), "only": True}
    assert edit(event_id, dates=dates, guest_list=True, spots=3).status_code == 200
    assert page(event_id)["spots"] == 3
    assert api("DELETE", f"/events/{event_id}", BOB, dates=dates).status_code == 204
    assert api("GET", f"/events/{event_id}/page").status_code == 404


# --- One and all later ones ---


def test_another_series_starts_on_that_date(db, series, change, starts, api):
    closes = at(SOON - timedelta(days=1), 12).isoformat()
    event_id = series(guest_list=True, spots=4, signup_closes=closes, poster=5)
    event = db.get(Event, event_id)
    db.add(EventPicture(event_id=event_id, jpeg=b"jpeg"))
    event.picture = "1b3a2f-abc"
    db.commit()

    later = change(event_id, DATES[2], False, **times(at(DATES[2], 20)))

    assert later != event_id
    assert starts(event_id, DATES[0]) == shown(at(DATES[0]), at(DATES[1]))
    assert starts(later) == shown(*(at(day, 20) for day in DATES[2:]))
    db.expire_all()
    one, other = db.get(Event, event_id), db.get(Event, later)
    for name in ("title", "org_id", "guest_list", "spots", "poster", "picture"):
        assert getattr(one, name) == getattr(other, name)
    assert api("GET", f"/pictures/{later}/1b3a2f-abc").data == b"jpeg"
    form = api("GET", f"/events/{later}", BOB).json
    assert form["recurrence_rule"]["count"] == 4
    # An event of one's own is not one more of the ten a day.
    assert one.created_at == other.created_at


def test_the_people_go_on_too(db, series, change, sign_up, go, line, sessions):
    event_id = series(guest_list=True)
    sign_up(event_id, B, A)
    sign_up(event_id, C, day=DATES[1])
    sign_up(event_id, C, day=DATES[3])
    go(A, event_id, DATES[4], going=False)

    later = change(event_id, DATES[2], False, **times(at(DATES[2], 20)))

    assert line(event_id, DATES[1]) == ([1, 0, 2], [])
    assert line(later, DATES[2]) == ([1, 0], [])
    assert line(later, DATES[3]) == ([1, 0, 2], [])
    assert line(later, DATES[4]) == ([1], [])
    assert set(sessions(event_id, A)) == set(isos(*DATES[:2]))
    assert (
        not db.query(GoingDate)
        .filter(GoingDate.event_id == event_id, GoingDate.day > DATES[1])
        .all()
    )


def test_the_line_goes_on_without_another_email(series, change, sign_up, line, post):
    event_id = series(guest_list=True, spots=1)
    sign_up(event_id, B, A, day=DATES[3])
    post()
    later = change(event_id, DATES[2], False, title="Chess")
    assert line(later, DATES[3]) == ([1], [0])
    assert post(later=True) == []


def test_a_link_from_before_leads_to_the_series_that_goes_on(series, change, page):
    event_id = series()
    second = change(event_id, DATES[2], False, title="Chess")
    to = DATES[4] + timedelta(days=1)
    third = change(second, DATES[4], False, **times(at(to)))

    def found(day=None):
        body = page(event_id, day)
        return body["id"], body["date"]["event_id"], body["date"]["day"]

    assert found(DATES[1]) == (event_id, event_id, DATES[1].isoformat())
    assert found(DATES[3]) == (second, second, DATES[3].isoformat())
    # It moved, and the link has the day before.
    assert found(DATES[4]) == (third, third, to.isoformat())
    assert found() == (event_id, event_id, SOON.isoformat())
    change(event_id, DATES[1], True, **times(at(DATES[1] - timedelta(days=2))))
    moved = (DATES[1] - timedelta(days=2)).isoformat()
    assert found(DATES[1]) == (event_id, event_id, moved)


def test_nobody_goes_to_a_date_that_is_not_there(series, change, go, api):
    """Someone has a page open while the host changes it."""
    event_id = series()
    change(event_id, DATES[2], False, title="Chess")
    for day in (DATES[0] + timedelta(days=1), DATES[3]):
        assert go(ALICE, event_id, day).status_code == 409
        assert go(ALICE, event_id, day, going=False).status_code == 204
    assert go(ALICE, event_id, DATES[1]).status_code == 204


def test_a_link_leads_on_when_its_series_is_gone(api, series, change, page):
    event_id = series()
    second = change(event_id, DATES[2], False, title="Chess")
    third = change(second, DATES[4], False, title="Go")
    for gone in (event_id, second):
        assert api("DELETE", f"/events/{gone}", BOB).status_code == 204
    assert page(event_id, DATES[4])["id"] == third


def test_a_link_without_a_day_leads_to_the_next_date(db, series, change, page):
    start = at(SOON - 2 * WEEK)
    event_id = series(start=start)
    later = change(event_id, SOON, False, title="Chess")
    assert page(event_id)["id"] == later


def test_exceptions_belong_to_the_series_they_are_in(
    series, change, cancel, starts, page
):
    event_id = series()
    change(event_id, DATES[1], True, title="One")
    change(event_id, DATES[2], True, title="Two", **times(at(DATES[2], 12)))
    change(event_id, DATES[3], True, location="DH 1212")
    cancel(event_id, DATES[4], True)

    later = change(event_id, DATES[2], False, **times(at(DATES[2], 20)))

    # What is chosen for this date and all later ones is for this one too.
    assert starts(later) == shown(*(at(day, 20) for day in (*DATES[2:4], DATES[5])))
    assert page(event_id, DATES[1])["title"] == "One"
    assert page(later, DATES[2])["title"] == "Two"
    assert page(later, DATES[3])["date"]["location"] == "DH 1212"


def test_what_is_before_a_date_that_moved_stays(series, change, cancel, starts):
    event_id = series()
    late = DATES[4] + timedelta(days=1)
    change(event_id, DATES[1], True, **times(at(late)))
    later = change(event_id, late, False, title="Chess")
    assert starts(later) == shown(at(late), at(DATES[5]))
    assert starts(event_id) == shown(*(at(DATES[n]) for n in (0, 2, 3, 4)))
    # Nothing of the pattern is before the first date.
    first = DATES[2] + timedelta(days=1)
    change(event_id, DATES[0], True, **times(at(first)))
    cancel(event_id, first, False)
    assert starts(event_id) == shown(at(DATES[2]))


def test_a_date_that_was_moved_past_the_others_stays_with_its_series(
    series, change, go, crossed_out, page
):
    event_id = series()
    go(ALICE, event_id)
    late = DATES[3] + timedelta(days=2)
    change(event_id, DATES[1], True, **times(at(late)))
    change(event_id, DATES[2], False, title="Chess")
    assert crossed_out(ALICE) == []
    assert page(event_id, late)["title"] == "Board games"


def test_who_goes_to_one_date_still_does_on_another_clock(series, go, edit, sessions):
    event_id = series(start=at(SOON, 22))
    go(CAROL, event_id, DATES[1])
    edit(event_id, event_timezone="Asia/Qatar")
    going = [day for day, (yes, _) in sessions(event_id, CAROL).items() if yes]
    assert going == isos(DATES[1] + timedelta(days=1))


def test_later_dates_on_another_day_of_the_week(series, change, go, starts, sessions):
    event_id = series()
    go(ALICE, event_id)
    go(CAROL, event_id, DATES[3])
    later = change(event_id, DATES[2], False, **times(at(DATES[2] + timedelta(days=1))))
    days = [day + timedelta(days=1) for day in DATES[2:]]
    assert starts(later) == shown(*map(at, days))
    assert set(sessions(later, ALICE)) == set(isos(*days))
    going = [day for day, (yes, _) in sessions(later, CAROL).items() if yes]
    assert going == isos(days[1])


def test_a_date_that_was_moved_to_another_weekday_stays_there(
    series, change, go, starts, crossed_out, edit
):
    event_id = series()
    go(ALICE, event_id)
    moved = DATES[2] + timedelta(days=2)
    change(event_id, DATES[2], True, **times(at(moved)))
    later = change(event_id, moved, False, **times(at(moved, 20)))
    assert starts(later) == shown(*(at(day, 20) for day in (moved, *DATES[3:])))
    assert crossed_out(ALICE) == []
    # A pattern that leaves out its own first date would cancel that.
    rule = {"frequency": "WEEKLY", "by_day": [WEEKDAYS[SOON.weekday()]]}
    dates = {"from": moved.isoformat(), "only": False}
    assert edit(later, dates=dates, repeats=rule).status_code == 400


def test_all_later_dates_are_also_those_of_a_later_series(
    api, series, change, go, cancel, starts, crossed_out
):
    event_id = series()
    middle = change(event_id, DATES[2], False, location="Wean Hall")
    last = change(middle, DATES[4], False, **times(at(DATES[4], 20)))
    go(ALICE, event_id)
    go(CAROL, last)

    path = f"/events/{event_id}?day={DATES[1]}"
    assert api("GET", path, BOB).json["tells"] == {"date": 1, "later": 2}
    changed = change(event_id, DATES[1], False, **times(at(DATES[1], 12)))
    parts = (changed, middle, last)
    assert [starts(id_) for id_ in parts] == [
        shown(*(at(day, 12) for day in days))
        for days in (DATES[1:2], DATES[2:4], DATES[4:])
    ]
    # What the host did not touch stays as it was made there.
    places = {
        api("GET", f"/events/{id_}/page").json["date"]["location"] for id_ in parts
    }
    assert places == {"Tepper 1300", "Wean Hall"}

    # Another pattern ends where the next series goes on.
    rule = {"frequency": "WEEKLY", "interval": 2, "count": 9}
    change(middle, DATES[2], False, repeats=rule)
    assert starts(middle) == shown(at(DATES[2], 12))
    assert len(starts(last)) == 2

    cancel(event_id, DATES[0], False)
    for id_ in (event_id, *parts):
        assert "id" not in api("GET", f"/events/{id_}/page").json
    assert crossed_out(CAROL) == isos(*DATES[4:])


def test_a_series_that_changed_is_still_one(
    series, change, go, page, api, world, sessions
):
    event_id = series(org_id=world["org1"])
    later = change(event_id, DATES[3], False, title="Chess")
    for id_, day in ((event_id, DATES[1]), (later, DATES[4])):
        found = [(d["event_id"], d["day"]) for d in page(id_, day)["next_dates"]]
        parts = [event_id] * 3 + [later] * 3
        assert found == list(zip(parts, isos(*DATES), strict=True))
    [poster] = api("GET", f"/organizations/{world['org1']}/summary").json["upcoming"]
    assert (poster["event_id"], poster["more_dates"]) == (event_id, 5)
    # Every time is also from then on, and no longer going too.
    for going in (True, False):
        go(ALICE, event_id, going=going)
        for id_ in (event_id, later):
            assert {yes for yes, _ in sessions(id_, ALICE).values()} == {going}


def test_a_series_that_no_longer_repeats_has_no_later_one(series, change, starts, api):
    event_id = series()
    later = change(event_id, DATES[3], False, title="Chess")
    change(event_id, DATES[0], False, repeats=None)
    assert starts(event_id) == shown(at(DATES[0]))
    assert api("GET", f"/events/{later}/page").status_code == 404


@pytest.mark.parametrize(
    "days_after, by_days, last",
    # As in recurrence.test.ts of the web app, for Thursdays.
    [(1, 1, 1), (0, 1, 1), (6, -1, 5), (6, 2, 6)],
)
def test_the_last_day_of_a_series_that_moves(
    hosted, edit, api, days_after, by_days, last
):
    """There are as many dates as before, and the last day only moves for that."""
    until = at(DATES[3] + timedelta(days=days_after), 23, 59)
    event_id = hosted(repeats={"frequency": "WEEKLY", "until": until.isoformat()})
    edit(event_id, **times(at(SOON + timedelta(days=by_days))))
    rule = api("GET", f"/events/{event_id}", BOB).json["recurrence_rule"]
    ends = datetime.fromisoformat(rule["until"]).astimezone(DEFAULT_TZ).date()
    assert ends == DATES[3] + timedelta(days=last)


def test_who_can_come_is_changed_for_every_date(series, change, page):
    closes = at(SOON - timedelta(days=1), 12)
    event_id = series(guest_list=True, signup_closes=closes.isoformat())
    # Two days before the third date.
    new = at(DATES[2] - timedelta(days=2), 12).isoformat()
    assert change(event_id, DATES[2], False, spots=9, signup_closes=new) == event_id
    body = page(event_id)
    assert body["spots"] == 9
    first = datetime.fromisoformat(body["signup_closes"])
    assert first == at(SOON - timedelta(days=2), 12)


def test_the_last_day_goes_along(series, change, page):
    closes = at(SOON - timedelta(days=1), 12).isoformat()
    event_id = series(guest_list=True, signup_closes=closes)
    later = change(event_id, DATES[2], False, title="Chess")
    found = datetime.fromisoformat(page(later, DATES[3])["signup_closes"])
    assert found == at(DATES[3] - timedelta(days=1), 12)


def test_a_series_can_end_earlier(series, change, go, starts, crossed_out, api):
    event_id = series()
    go(ALICE, event_id)
    until = at(DATES[3], 23).isoformat()
    rule = {"frequency": "WEEKLY", "until": until}
    later = change(event_id, DATES[2], False, repeats=rule, message="Exams")
    assert starts(later) == shown(at(DATES[2]), at(DATES[3]))
    assert crossed_out(ALICE) == isos(*DATES[4:])

    change(later, DATES[2], False, repeats=None)
    assert starts(later) == shown(at(DATES[2]))
    # Longer again, and those dates are on.
    change(later, DATES[2], False, repeats={"frequency": "WEEKLY", "count": 3})
    assert starts(later) == shown(*map(at, DATES[2:5]))
    assert crossed_out(ALICE) == isos(DATES[5])


def test_a_linked_calendar_keeps_its_secret(db, series, change, page, world):
    event_id = series(org_id=world["org1"])
    event = db.get(Event, event_id)
    event.calendar_source_id, event.ical_uid = world["cs1"], "abc"
    event.source_url, event.user_edited = "https://calendar.test/private", None
    db.commit()
    later = change(event_id, DATES[2], False, title="Chess")
    db.expire_all()
    one, other = db.get(Event, event_id), db.get(Event, later)
    assert (other.calendar_source_id, other.ical_uid, other.source_url) == (
        None,
        None,
        None,
    )
    # Neither is updated from there any more.
    assert one.user_edited and other.user_edited
    assert page(later)["source_url"] is None


# --- Canceling ---


def test_one_date_is_canceled(series, go, cancel, crossed_out, api, starts, sessions):
    event_id = series(poster=7)
    go(ALICE, event_id)
    go(CAROL, event_id, DATES[2])
    cancel(event_id, DATES[1], True, message="Snow")

    assert starts(event_id) == shown(*(at(day) for day in DATES if day != DATES[1]))
    assert crossed_out(ALICE) == isos(DATES[1])
    assert crossed_out(CAROL) == []
    assert DATES[1].isoformat() not in sessions(event_id, CAROL)
    # What the host said about it is only for those who wanted to go, and for the host.
    for user, message in ((None, None), (CAROL, None), (ALICE, "Snow"), (BOB, "Snow")):
        path = f"/events/{event_id}/page?day={DATES[1]}"
        page = api("GET", path, user).json
        assert (page["canceled"], page["host"]) == ("Board games", "Test User")
        assert (page["day"], page["message"]) == (DATES[1].isoformat(), message)
        # It keeps the poster that people know it by, and leads nowhere from a person.
        assert (page["poster"], page["org"], page["is_listed"]) == (7, None, True)
    assert api("GET", f"/events/{event_id}/page").json["id"] == event_id


def test_a_date_and_all_later_ones_are_canceled(
    series, go, change, cancel, crossed_out, starts, api
):
    event_id = series()
    change(event_id, DATES[4], True, title="Finals")
    go(ALICE, event_id)
    cancel(event_id, DATES[2], False)
    assert starts(event_id) == shown(at(DATES[0]), at(DATES[1]))
    assert crossed_out(ALICE) == isos(*DATES[2:])
    canceled = api("GET", f"/events/{event_id}/page?day={DATES[4]}").json
    assert canceled["canceled"] == "Finals"


def test_what_nobody_goes_to_leaves_no_trace(series, cancel, api, starts):
    event_id = series()
    cancel(event_id, DATES[1], True)
    assert api("GET", f"/events/{event_id}/page?day={DATES[1]}").status_code == 404
    cancel(event_id, DATES[0], False)
    assert api("GET", f"/events/{event_id}/page").status_code == 404


def test_the_last_date_takes_the_event_with_it(series, cancel, go, api, db):
    event_id = series()
    go(ALICE, event_id)
    cancel(event_id, DATES[1], False)
    cancel(event_id, DATES[0], True, message="Bye")
    assert db.query(Event).filter_by(id=event_id).count() == 0
    answer = api("GET", f"/events/{event_id}/page", ALICE).json
    assert (answer["day"], answer["message"]) == (SOON.isoformat(), "Bye")


def test_hiding_one_part_of_a_series_hides_all_of_it(series, change, edit, page, api):
    event_id = series()
    middle = change(event_id, DATES[1], False, title="Chess")
    last = change(middle, DATES[2], False, title="Go")
    for is_listed in (False, True):
        assert edit(middle, is_listed=is_listed).status_code == 200
        parts = [page(id_, user=BOB) for id_ in (event_id, middle, last)]
        assert {part["is_listed"] for part in parts} == {is_listed}
        # With one link.
        assert len({part["key"] for part in parts}) == 1


def test_a_link_to_a_canceled_date_of_the_next_series(series, change, cancel, go, api):
    event_id = series()
    later = change(event_id, DATES[2], False, title="Chess")
    go(ALICE, later)
    cancel(later, DATES[3], True)
    answer = api("GET", f"/events/{event_id}/page?day={DATES[3]}").json
    assert answer["canceled"] == "Chess"


def test_a_link_to_a_series_of_which_nothing_is_left(series, change, cancel, go, api):
    event_id = series()
    later = change(event_id, DATES[3], False, title="Chess")
    go(ALICE, event_id)
    cancel(event_id, DATES[0], False)

    def found(id_, day=None):
        query = f"?day={day}" if day else ""
        answer = api("GET", f"/events/{id_}/page{query}").json
        return answer["canceled"], answer["day"]

    # Whichever part of it the link is of.
    for id_ in (event_id, later):
        assert found(id_, DATES[1]) == ("Board games", DATES[1].isoformat())
        assert found(id_, DATES[4]) == ("Chess", DATES[4].isoformat())
        near = DATES[4] + timedelta(days=1)
        assert found(id_, near) == ("Chess", DATES[4].isoformat())
        assert found(id_) == ("Board games", DATES[0].isoformat())


def test_a_date_without_an_end_in_sight_is_not_the_last(db, hosted, cancel):
    event_id = hosted(repeats={"frequency": "YEARLY"})
    cancel(event_id, SOON, True)
    assert db.query(Event).filter_by(id=event_id).count() == 1


def test_a_canceled_date_is_on_again_in_the_later_series(
    series, go, change, cancel, crossed_out, sessions
):
    event_id = series()
    go(ALICE, event_id)
    go(CAROL, event_id, DATES[3])
    cancel(event_id, DATES[3], True)
    later = change(event_id, DATES[2], False, title="Chess")
    change(later, DATES[4], True, **times(at(DATES[3])))
    assert crossed_out(ALICE) == []
    # Carol said yes to the date that was canceled, and not to this one.
    assert sessions(later, CAROL)[DATES[3].isoformat()] == (False, False)


def test_a_canceled_date_stays_so_when_the_others_move(
    series, go, change, cancel, starts, crossed_out
):
    event_id = series()
    go(ALICE, event_id)
    cancel(event_id, DATES[1], True)
    change(event_id, DATES[0], False, **times(at(SOON, 20)))
    left = [day for day in DATES if day != DATES[1]]
    assert starts(event_id) == shown(*(at(day, 20) for day in left))
    assert crossed_out(ALICE) == isos(DATES[1])


# --- Who hears of it ---


def test_one_date_that_moves_is_one_email(series, go, change, post):
    event_id = series()
    go(A, event_id)
    go(B, event_id, DATES[3])
    go(C, event_id, DATES[4])
    change(event_id, DATES[3], True, message="Later", **times(at(DATES[3], 20)))
    messages = post(later=True)
    assert told(messages) == [
        ("0", "Moved to 8 PM: Board games"),
        ("1", "Moved to 8 PM: Board games"),
    ]
    assert '"Later"' in text_of(messages[0])
    assert "Later dates" not in text_of(messages[0])


def test_later_dates_that_move_are_one_email(series, go, change, post):
    event_id = series()
    go(A, event_id)
    go(B, event_id, DATES[1])
    go(C, event_id, DATES[4])
    later = change(event_id, DATES[2], False, **times(at(DATES[2], 20)))
    # It is still the same email after another change.
    change(later, DATES[2], False, **times(at(DATES[2], 21)))
    first, second = post(later=True)
    assert told([first, second]) == [
        ("0", "Moved to 9 PM: Board games"),
        ("2", "Moved to 9 PM: Board games"),
    ]
    assert "Was: 6 PM" in text_of(first)
    assert f"/events/{later}?day={DATES[2]}" in text_of(first)
    assert "Later dates also moved." in text_of(first)


def test_canceled_dates_are_one_email(series, go, cancel, post):
    event_id = series()
    go(A, event_id)
    go(B, event_id, DATES[2])
    cancel(event_id, DATES[2], True, message="Snow")
    messages = post(later=True)
    day = f"{DATES[2]:%a, %b} {DATES[2].day}"
    assert told(messages) == [(n, f"Canceled: Board games, {day}") for n in "01"]
    assert '"Snow"' in text_of(messages[0])
    assert "also canceled" not in text_of(messages[0])

    cancel(event_id, DATES[3], False)
    [message] = post(later=True)
    assert told([message])[0][0] == "0"
    assert "2 more dates were also canceled." in text_of(message)


def test_other_dates_are_still_confirmed(series, sign_up, cancel, post):
    event_id = series(guest_list=True)
    sign_up(event_id, A, day=DATES[1])
    sign_up(event_id, A, day=DATES[2])
    cancel(event_id, DATES[1], True)
    subjects = [subject for _, subject in told(post(later=True))]
    assert len(subjects) == 2
    assert "You're signed up: Board games" in subjects
    assert any(subject.startswith("Canceled") for subject in subjects)


# --- What an import changes ---

SOURCE = "https://club.test/"


@pytest.fixture
def listed(db, world):
    """Reads a list again: {number: fields}, all of a club."""
    same = {
        "org_id": world["org1"],
        "category_id": world["cat1"],
        "event_timezone": "America/New_York",
        "is_all_day": False,
        "semester": "Spring_27",
        "location": "Tepper 1300",
    }

    def read_list(events, repeats=None):
        listings = [
            Listing(
                {
                    **same,
                    "title": f"Game {n}",
                    "source_url": f"{SOURCE}{n}",
                    "start_datetime": start,
                    "end_datetime": start + timedelta(hours=1),
                },
                repeats,
            )
            for n, start in events.items()
        ]
        source = Event.source_url.like(f"{SOURCE}%")
        sync(db, None, listings, source, [lambda e: e.source_url], most_gone=99)
        db.commit()
        rows = db.query(Event).filter(source).order_by(Event.source_url)
        return [row.id for row in rows]

    return read_list


def weekly(*skip, hour=18):
    return Repeats(
        start=at(SOON, hour),
        by_day=(f"{SOON:%a}"[:2].upper(),),
        count=6,
        skip=frozenset(at(day, hour) for day in skip),
    )


def test_a_date_that_an_import_leaves_out_is_canceled(listed, go, crossed_out, post):
    [event_id] = listed({1: at(SOON)}, weekly())
    go(A, event_id)
    go(B, event_id, DATES[1])
    listed({1: at(SOON)}, weekly(DATES[2]))
    assert crossed_out(A) == isos(DATES[2])
    assert crossed_out(B) == []
    assert [who for who, _ in told(post(later=True))] == ["0"]


def test_sign_ups_close_as_long_before_when_a_source_moves_an_event(
    listed, edit, page, db
):
    [event_id] = listed({1: at(SOON)})
    closes = at(SOON - timedelta(days=1), 12).isoformat()
    edit(event_id, guest_list=True, signup_closes=closes)
    listed({1: at(DATES[1], 20)})
    found = datetime.fromisoformat(page(event_id)["signup_closes"])
    assert found == at(DATES[1] - timedelta(days=1), 14)
    # The version before this one still reads the time itself.
    assert db.get(Event, event_id, populate_existing=True).signup_closes == found


def test_dates_without_a_pattern_make_no_new_ones(listed, page, change, cancel, starts):
    days = [DATES[0], DATES[2], DATES[4], DATES[5]]
    dates = Repeats(at(SOON), frequency=None, extra=frozenset(map(at, days)))
    [event_id] = listed({1: at(SOON)}, dates)
    assert page(event_id)["repeats"] == "other"
    later = change(event_id, days[1], False, **times(at(days[1], 20)))
    assert starts(event_id) == shown(at(days[0]))
    cancel(later, days[3], False)
    assert starts(later) == shown(at(days[1], 20), at(days[2], 20))


def test_a_date_that_comes_back_was_never_canceled(listed, go, crossed_out, post):
    [event_id] = listed({1: at(SOON)}, weekly())
    go(A, event_id)
    listed({1: at(SOON)}, weekly(DATES[2]))
    listed({1: at(SOON)}, weekly())
    assert crossed_out(A) == []
    assert post(later=True) == []


@pytest.mark.parametrize("number, sent", [(5, 5), (6, 0)])
def test_a_wrong_read_does_not_send_a_wave(listed, go, post, caplog, number, sent):
    events = {n: at(SOON) for n in range(number + 2)}
    # What nobody goes to does not count.
    for event_id in listed(events)[:number]:
        go(A, event_id)
    # Half of them move, and the others are gone.
    listed({n: at(SOON, 20) for n in events if n < 3 or n >= number})
    assert len(post(later=True)) == sent
    errors = [r.getMessage() for r in caplog.records if r.levelname == "ERROR"]
    if sent:
        assert errors == []
    else:
        assert "moved 3 and canceled 3 events" in errors[0]


# --- A message to guests ---


@pytest.fixture
def write(api):
    def send(event_id, user=BOB, day=SOON, message="Bring a mug", **more):
        body = {"day": day.isoformat(), "message": message, **more}
        return api("POST", f"/events/{event_id}/guests/message", user, **body)

    return send


def test_a_message_goes_to_those_who_are_in(hosted, sign_up, write, post):
    event_id = hosted(guest_list=True, spots=1)
    sign_up(event_id, A, B)
    post()
    assert write(event_id).json == {"sent": 1}
    [message] = post()
    assert told([message]) == [("0", "Board games")]
    assert '"Bring a mug"\nTest User\n' in text_of(message)
    assert "Replies to this email don't reach the host." in text_of(message)
    assert message["Reply-To"] == "team@cal.test"
    assert BOB["email"] not in message.as_string()

    assert write(event_id, waiting=True, can_reply=True).json == {"sent": 2}
    messages = post()
    assert [who for who, _ in told(messages)] == ["0", "1"]
    assert messages[0]["Reply-To"] == BOB["email"]
    assert "Replies go to Test User." in text_of(messages[0])


def test_a_message_is_about_one_date(series, sign_up, write, post):
    event_id = series(guest_list=True)
    sign_up(event_id, A, day=DATES[1])
    sign_up(event_id, B, day=DATES[2])
    post()
    write(event_id, day=DATES[2])
    assert [who for who, _ in told(post())] == ["1"]


def test_three_messages_a_day(hosted, sign_up, write):
    event_id, other = (hosted(guest_list=True, title=t) for t in ("X", "Y"))
    sign_up(event_id, A, B)
    sign_up(other, A)
    assert [write(event_id).status_code for _ in range(4)] == [200, 200, 200, 429]
    assert write(other).status_code == 200


def test_only_the_hosts_write_to_guests(hosted, sign_up, write, world, api):
    event_id = hosted(guest_list=True, org_id=world["org1"])
    sign_up(event_id, A)
    assert write(event_id, ALICE).status_code == 403
    # Who cannot see the names cannot write to them.
    assert write(event_id, SITE_ADMIN).status_code == 403
    assert write(hosted(title="Open")).status_code == 404
    assert write(hosted(guest_list=True, title="Empty")).status_code == 409
    for bad in ({"message": " "}, {"message": "x" * 2001}, {"waiting": 1}):
        assert write(event_id, **bad).status_code == 400


def test_without_email_nobody_is_promised_one(monkeypatch, api, hosted):
    event_id = hosted(guest_list=True)

    def says():
        guests = api("GET", f"/events/{event_id}/guests", BOB).json
        return guests["has_email"], api("GET", "/me", BOB).json["has_email"]

    assert says() == (True, True)
    monkeypatch.delenv("EMAIL_DIR")
    assert says() == (False, False)


def test_a_series_leaves_out_breaks_until_the_host_wants_them(
    hosted, edit, cancel, api, page, db
):
    # The third date and the fifth one. Of the other two, one is no day off and the first is where the host put it.
    notes = {2: "No classes.", 4: "The University is closed today.", 1: "No exams."}
    for n, note in {0: "No classes.", **notes}.items():
        db.add(AcademicDate(day=DATES[n], name=f"Day {n}", note=note))
    db.commit()
    pattern = {"frequency": "WEEKLY", "count": 6}

    def days():
        return [d["day"] for d in page(event_id)["next_dates"]]

    def left(*gone):
        return [day.isoformat() for n, day in enumerate(DATES) if n not in gone]

    def is_skipping():
        rule = api("GET", f"/events/{event_id}", BOB).json["recurrence_rule"]
        return rule["skips_days_off"]

    event_id = hosted(repeats={**pattern, "skips_days_off": True})
    assert days() == left(2, 4)
    assert is_skipping()

    # A date that the host cancels stays canceled when the breaks come back.
    cancel(event_id, DATES[3], only=True)
    edit(event_id, repeats={**pattern, "skips_days_off": False})
    assert days() == left(3)
    assert not is_skipping()

    # So does one on such a day, as long as the others are on.
    cancel(event_id, DATES[2], only=True)
    edit(event_id, repeats={**pattern, "skips_days_off": False})
    assert days() == left(2, 3)
