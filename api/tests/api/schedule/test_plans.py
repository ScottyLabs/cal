"""Finding a time: who sees what, and the event that comes out of it."""

# ruff: noqa: F401, F811

from datetime import date, timedelta

import pytest

from app.api import plans
from app.models.models import (
    AcademicDate,
    Event,
    EventOccurrence,
    Plan,
    PlanAnswer,
    Schedule,
    ScheduleOrg,
    Update,
    UserSavedEvent,
)
from app.models.recurrence_rule import with_days
from app.models.schedule import this_semester

from ..conftest import ALICE, BOB
from .test_hosting import TODAY, WEEK, api, at, go, host, hosted, student

DAY = TODAY + timedelta(days=1)
A, B = student(1), student(2)
WHEN = {
    "first_day": DAY.isoformat(),
    "last_day": (DAY + timedelta(days=1)).isoformat(),
    "day_start": 9 * 60,
    "day_end": 22 * 60,
    "minutes": 60,
}


@pytest.fixture
def make(api):
    def create(user=BOB, **fields):
        said = {
            "title": "15-440 project",
            "location": "GHC 4401",
            "event_timezone": "America/New_York",
            **WHEN,
            **fields,
        }
        return api("POST", "/plans", user, **said)

    return create


@pytest.fixture
def plan(make):
    return f"/plans/{make().get_json()['token']}"


@pytest.fixture
def answer(api, plan):
    def put(user, *spans, day=DAY):
        busy = {day.isoformat(): list(spans)} if spans else {}
        return api("PUT", f"{plan}/answer", user, busy=busy).status_code

    return put


@pytest.fixture
def busy(api, plan):
    """What someone sees of everyone, on the first day."""

    def get(user=BOB):
        people = api("GET", plan, user).get_json()["people"]
        return [person["busy"].get(DAY.isoformat(), []) for person in people]

    return get


@pytest.fixture
def lecture(db, alice, add_course, event_factory):
    """Of Alice, from 10 to 10:50."""
    course = add_course()
    event = event_factory(
        org=course,
        title="15122 A",
        semester=this_semester(),
        location="Pittsburgh, Pennsylvania",
        kind="class",
        start_datetime=at(DAY, 10),
        end_datetime=at(DAY, 10, 50),
    )
    schedule = Schedule(user_id=alice.id, semester=this_semester())
    db.add(schedule)
    db.flush()
    db.add(ScheduleOrg(schedule_id=schedule.id, org_id=course.id))
    db.commit()
    return event


def test_only_you_see_what_is_in_your_way(api, host, lecture, plan, answer, busy):
    assert answer(ALICE, [660, 720], [900, 930]) == 204
    host(ALICE, start=at(DAY, 20))

    seen = api("GET", plan, BOB)
    assert "15-122" not in seen.get_data(as_text=True)
    assert "Board games" not in seen.get_data(as_text=True)
    # Her class goes on into what she marked, and nobody can tell where it ends.
    assert busy() == [[], [[600, 720], [900, 930], [1200, 1260]]]
    assert [p["has_classes"] for p in seen.get_json()["people"]] == [False, True]

    you = api("GET", plan, ALICE).get_json()["you"]
    assert [s["title"] for s in you["taken"][DAY.isoformat()]] == [
        "15-122",
        "Board games",
    ]
    assert you["marked"] == {DAY.isoformat(): [[660, 720], [900, 930]]}


def test_what_someone_would_skip_does_not_keep_them_busy(api, lecture, plan, busy):
    def skip(*spans):
        times = {DAY.isoformat(): list(spans)}
        return api("PUT", f"{plan}/answer", ALICE, busy={}, skips=times).status_code

    assert skip([600, 660]) == 204
    assert busy() == [[], []]
    assert api("GET", plan, ALICE).json["you"]["skips"] == {
        DAY.isoformat(): [[600, 660]]
    }
    skip([540, 615], [630, 645])
    assert busy() == [[], [[615, 630], [645, 660]]]
    assert skip([600]) == 400


def test_a_class_that_moves_moves_in_the_answer(db, lecture, answer, busy):
    answer(ALICE)
    lecture.start_datetime, lecture.end_datetime = at(DAY, 13), at(DAY, 13, 50)
    db.commit()
    assert busy()[1] == [[780, 840]]


def test_without_signing_in_it_only_says_who_asks_and_what_for(api, plan, answer):
    answer(A, [540, 600])
    seen = api("GET", plan).get_json()
    assert seen["title"] == "15-440 project"
    assert seen["asks"]
    assert not seen.keys() & {"people", "you", "version"}


def test_who_made_or_answered_it_finds_it_again_until_it_has_a_time(api, plan, answer):
    def mine(user):
        return [
            (found["is_yours"], found["answers"])
            for found in api("GET", "/plans", user).get_json()
        ]

    answer(A)
    assert [mine(user) for user in (BOB, A, B)] == [[(True, 1)], [(False, 1)], []]
    api("POST", f"{plan}/event", BOB, start=at(DAY, 12).isoformat())
    assert [mine(user) for user in (BOB, A)] == [[], []]


def test_answers_only_what_is_new(api, plan, answer):
    version = api("GET", plan, BOB).get_json()["version"]

    def ask():
        return api("GET", f"{plan}?known={version}", BOB).status_code

    assert ask() == 204
    answer(A)
    assert ask() == 200


def test_what_you_hold_with_another_host_keeps_you_busy(api, hosted, plan, answer):
    event_id = hosted(start=at(DAY, 12))
    api("PUT", f"/events/{event_id}/host", BOB, andrew_id="alice")
    answer(ALICE)
    seen = api("GET", plan, ALICE).json
    assert [person["busy"] for person in seen["people"]][1] == {}
    api("POST", f"/events/{event_id}/host", ALICE)
    # Someone who has the page open sees it too.
    after = api("GET", f"{plan}?known={seen['version']}", ALICE)
    assert after.json["people"][1]["busy"] == {DAY.isoformat(): [[720, 780]]}


def test_only_who_asks_can_change_it(api, plan, answer):
    answer(A)
    answer(B)
    people = api("GET", plan, A).get_json()["people"]
    a = next(p["id"] for p in people if p["is_you"])
    b = max(p["id"] for p in people)
    assert api("PATCH", plan, A, **WHEN).status_code == 403
    assert api("DELETE", plan, A).status_code == 403
    assert api("DELETE", f"{plan}/answers/{b}", A).status_code == 403
    start = at(DAY, 12).isoformat()
    assert api("POST", f"{plan}/event", A, start=start).status_code == 403

    assert api("DELETE", f"{plan}/answers/{a}", A).status_code == 204
    assert api("DELETE", f"{plan}/answers/{b}", BOB).status_code == 204
    assert len(api("GET", plan, BOB).get_json()["people"]) == 1
    assert api("DELETE", plan, BOB).status_code == 204
    assert api("GET", plan).status_code == 404


def test_a_typo_can_be_put_right_without_losing_the_responses(api, plan, answer):
    answer(A)
    said = {"title": "15-440 demo", "location": " GHC 5222 ", "description": ""}
    assert api("PATCH", plan, BOB, **WHEN, **said).status_code == 204
    seen = api("GET", plan, BOB).get_json()
    assert (seen["title"], seen["location"]) == ("15-440 demo", "GHC 5222")
    assert len(seen["people"]) == 2
    assert api("PATCH", plan, BOB, **WHEN, title=" ").status_code == 400


def test_says_when_someone_is_free_only_for_what_they_answered_about(
    api, host, plan, answer
):
    """Or whoever asks could read a whole semester of someone who answered about one afternoon."""
    for day in (DAY, DAY + WEEK):
        for hour in (11, 20):
            host(A, title=f"Private {day} {hour}", start=at(day, hour))
    answer(A)

    def seen(**when):
        assert api("PATCH", plan, BOB, **{**WHEN, **when}).status_code == 204
        people = api("GET", plan, B).get_json()["people"]
        return [(person["asked"], person["busy"]) for person in people]

    first, next_ = DAY.isoformat(), (DAY + WEEK).isoformat()
    morning = {"last_day": first, "day_end": 720}
    both = ({first: [540, 720]}, {first: [[660, 720]]})
    # Who asks has answered about what they ask. Each only until they are asked about more.
    assert seen(**morning) == [
        ({first: [540, 720]}, {}),
        ({first: [540, 1320]}, both[1]),
    ]
    answer(A)
    assert seen(**morning)[1] == both
    assert seen(last_day=first)[1] == both
    assert seen(first_day=next_, last_day=next_) == [
        ({next_: [540, 1320]}, {}),
        ({}, {}),
    ]
    answer(A)
    assert seen(first_day=next_, last_day=next_)[1][1] == {
        next_: [[660, 720], [1200, 1260]]
    }


def test_says_nothing_of_anyone_once_its_days_are_over(api, db, plan, answer):
    answer(A)
    over = {"first_day": TODAY - WEEK, "last_day": TODAY - timedelta(days=1)}
    db.query(Plan).update(over)
    db.commit()
    for user in (A, B, BOB):
        assert not api("GET", plan, user).get_json().keys() & {"people", "you"}
    assert answer(B) == 409


def test_becomes_an_event_of_everyone_who_answered(db, api, plan, answer):
    answer(A)
    answer(B, [720, 780])

    def choose(hour):
        return api("POST", f"{plan}/event", BOB, start=at(DAY, hour).isoformat())

    assert choose(21).status_code == 201
    event = db.query(Event).filter_by(title="15-440 project").one()
    assert not event.is_listed
    assert event.end_datetime - event.start_datetime == timedelta(hours=1)
    # Bob holds it, so he is there anyway.
    guests = {row.user_id for row in db.query(UserSavedEvent)}
    assert len(guests) == 2
    assert {(e.kind, e.user_id) for e in db.query(Update)} == {
        ("time", id_) for id_ in guests
    }
    for user in (A, BOB):
        days = {"start": DAY.isoformat(), "end": (DAY + timedelta(days=1)).isoformat()}
        found = api("GET", f"/calendar?start={days['start']}&end={days['end']}", user)
        assert [s["going"] for s in found.get_json()] == [True]

    # From now on the link leads there, and a second click makes no second one.
    assert api("GET", plan).get_json()["event_id"] == event.id
    assert api("GET", plan).get_json()["event_key"] == event.key
    assert choose(12).get_json() == {"event_id": event.id, "key": event.key}
    assert db.query(PlanAnswer).count() == 0
    assert answer(A) == 409


def weekly(times=8, interval=1, first=0):
    """What someone hosts or asks for: `first` weeks after the first day."""
    return first, {"frequency": "WEEKLY", "interval": interval, "count": times}


@pytest.mark.parametrize(
    ("asked", "theirs", "is_busy"),
    [
        # One concert does not take all Thursdays.
        (weekly(), [(0, None), (3, None)], False),
        # Neither a break nor the weeks before classes free them.
        (weekly(), [weekly(first=2)], True),
        (weekly(), [weekly(2, first=6)], True),
        (weekly(4), [weekly(first=4)], False),
        (weekly(interval=2), [weekly(interval=2)], True),
        (weekly(interval=2), [weekly(interval=2, first=1)], False),
        ((0, {"frequency": "MONTHLY", "count": 4}), [weekly(20)], True),
        # It is over before there is a second date.
        (weekly(1), [(0, None)], True),
    ],
)
def test_who_is_free_every_time(api, host, make, asked, theirs, is_busy):
    for first, repeats in theirs:
        start, title = at(DAY + first * WEEK, 10), f"Concert {first}"
        made = host(ALICE, start=start, repeats=repeats, title=title)
        assert made.status_code == 201
    plan = f"/plans/{make(repeats=asked[1]).get_json()['token']}"
    api("PUT", f"{plan}/answer", ALICE, busy={})
    seen = api("GET", plan, ALICE).get_json()
    busy = {DAY.isoformat(): [[600, 660]]} if is_busy else {}
    assert seen["people"][1]["busy"] == busy
    assert len(seen["you"]["taken"].get(DAY.isoformat(), [])) == is_busy


def test_a_class_of_a_mini_that_is_still_to_come_is_in_the_way(
    db, api, lecture, make, recurrence_rule_factory
):
    first = DAY + 3 * WEEK
    lecture.start_datetime, lecture.end_datetime = at(first, 10), at(first, 10, 50)
    recurrence_rule_factory(
        event_id=lecture.id,
        by_day=[first.strftime("%a")[:2].upper()],
        until=at(first + 3 * WEEK, 23),
    )
    db.commit()
    for repeats, busy in ((weekly()[1], [[600, 660]]), (None, None)):
        plan = f"/plans/{make(repeats=repeats).get_json()['token']}"
        api("PUT", f"{plan}/answer", ALICE, busy={})
        people = api("GET", plan, BOB).get_json()["people"]
        assert people[1]["busy"].get(DAY.isoformat()) == busy


def test_single_dates_of_what_repeats_are_no_habit(api, hosted, go, make):
    event_id = hosted(user=A, start=at(DAY, 10), repeats=weekly()[1])
    for week in (1, 2):
        go(ALICE, event_id, DAY + week * WEEK)
    plan = f"/plans/{make(repeats=weekly()[1]).get_json()['token']}"
    api("PUT", f"{plan}/answer", ALICE, busy={})
    assert api("GET", plan, BOB).get_json()["people"][1]["busy"] == {}


def test_becomes_an_event_that_repeats_from_the_chosen_day(db, api, make):
    db.add(AcademicDate(day=DAY + 2 * WEEK, name="Break", note="No Classes"))
    db.commit()
    until = at(DAY + 4 * WEEK, 23, 59).isoformat()
    repeats = {"frequency": "WEEKLY", "until": until, "skips_days_off": True}
    plan = f"/plans/{make(repeats=repeats).get_json()['token']}"
    assert api("GET", plan).get_json()["repeats"] == {
        **repeats,
        "interval": 1,
        "count": None,
    }
    api("PUT", f"{plan}/answer", A, busy={})
    chosen = api("POST", f"{plan}/event", BOB, start=at(DAY, 12).isoformat())
    event = db.get(Event, chosen.get_json()["event_id"])
    assert [date_.start_datetime for date_ in event.event_occurrences] == [
        at(DAY + week * WEEK, 12) for week in (0, 1, 3, 4)
    ]
    days = {"start": DAY + 3 * WEEK, "end": DAY + 4 * WEEK}
    found = api("GET", "/calendar?start={start}&end={end}".format(**days), A)
    assert [(s["going"], s["every"]) for s in found.get_json()] == [(True, True)]


@pytest.mark.parametrize(("day", "code"), [(14, "2TH"), (29, "-1FR"), (28, "4TH")])
def test_every_month_is_on_the_weekday_of_the_first_date(day, code):
    start = at(date(2027, 1, day))
    assert with_days({"frequency": "MONTHLY"}, start)["by_day"] == [code]


@pytest.mark.parametrize(
    "wrong",
    [
        {"last_day": (DAY + timedelta(days=14)).isoformat()},
        {"last_day": (DAY - timedelta(days=1)).isoformat()},
        {"day_end": 9 * 60 + 30},
        {"minutes": 7},
        {"title": ""},
        {"event_timezone": "Mars"},
        {"repeats": {"frequency": "SOMETIMES", "count": 2}},
        {"repeats": {"frequency": "WEEKLY", "until": TODAY.isoformat()}},
    ],
)
def test_needs_days_and_hours_that_make_sense(make, wrong):
    assert make(**wrong).status_code == 400


@pytest.mark.parametrize("hour", [8, 22])
def test_the_time_is_one_that_was_asked_about(api, plan, hour):
    start = at(DAY, hour).isoformat()
    assert api("POST", f"{plan}/event", BOB, start=start).status_code == 400


def test_has_room_for_so_many_people(api, plan, answer, monkeypatch):
    monkeypatch.setattr(plans, "MAX_PEOPLE", 2)
    assert [answer(A), answer(B), answer(A)] == [204, 409, 204]
