from datetime import timedelta

import pytest

from app.models.models import (
    Event,
    EventOccurrence,
    GoingDate,
    Organization,
    UserSavedEvent,
)

from ..conftest import ALICE, BOB
from .conftest import NOW

DAY = NOW.date().isoformat()
NEXT_WEEK = (NOW + timedelta(weeks=1)).date().isoformat()


@pytest.fixture
def go(client, bearer):
    """Applies (event id, day, going) changes."""

    def put(schedule_id, *changes, user=ALICE):
        body = {
            "schedule_id": schedule_id,
            "changes": [
                {"event_id": event_id, "day": day, "going": going}
                for event_id, day, going in changes
            ],
        }
        return client.put("/api/calendar/going", json=body, headers=bearer(**user))

    return put


@pytest.fixture
def meeting(
    db, org_factory, event_factory, recurrence_rule_factory, occurrence_factory
):
    """A club that meets today and in a week."""
    club = org_factory(name="KGB", type="CLUB")
    event = event_factory(org=club, title="Meeting", start_datetime=NOW)
    recurrence_rule_factory(event_id=event.id)
    for week in range(2):
        occurrence_factory(event.id, NOW + timedelta(weeks=week))
    db.commit()
    return event.id


def test_every_section_and_club_is_there_and_only_the_chosen_one_is_gone_to(
    db, add_course, occurrences, schedule, choose, calendar, meeting
):
    db.query(Organization).filter_by(name="KGB").one().logo_url = "https://logo.test"
    org = add_course("Lec", "A", "B")
    add_course("Z", name="15-150 Not followed")
    schedule_id = schedule(org)
    occurrences()
    choose(schedule_id, org, "B")

    sessions = calendar(schedule_id)

    classes = {s["section"]: s["going"] for s in sessions if s["kind"] == "class"}
    assert classes == {"Lec": True, "A": False, "B": True}
    club = next(s for s in sessions if s["kind"] == "event")
    assert (
        club.items()
        >= {
            "event_id": meeting,
            "day": DAY,
            "host": "KGB",
            "logo": "https://logo.test",
            "repeats": "weekly",
            "going": False,
            "every": False,
        }.items()
    )


def test_help_is_for_a_course(
    db, add_course, org_factory, event_factory, occurrence_factory, schedule, calendar
):
    course = add_course("A")
    center = org_factory(name="SASC", type="DEPARTMENT")
    office = org_factory(name="Career Center", type="GROUP")
    titles = {
        "Fair in Pittsburgh 15213": office,
        "Office hours": course,
        "15-122 Supplemental Instruction": center,
        "15-150 Supplemental Instruction": center,
        "How to study": center,
    }
    for title, org in titles.items():
        occurrence_factory(event_factory(org=org, title=title).id, NOW)
    db.commit()

    sessions = calendar(schedule(course))

    assert {(s["title"], s["kind"], s.get("course_id")) for s in sessions} == {
        ("Office hours", "help", course.id),
        ("15-122 Supplemental Instruction", "help", course.id),
        ("How to study", "event", None),
        ("Fair in Pittsburgh 15213", "event", None),
    }


def test_a_date_can_differ_from_the_series(schedule, calendar, go, meeting, db):
    schedule_id = schedule()

    def answers():
        return [(s["day"], s["going"], s["every"]) for s in calendar(schedule_id)]

    assert go(schedule_id, (meeting, NEXT_WEEK, True)).status_code == 204
    assert answers() == [(DAY, False, False), (NEXT_WEEK, True, False)]

    go(schedule_id, (meeting, None, True))
    assert answers() == [(DAY, True, True), (NEXT_WEEK, True, True)]

    go(schedule_id, (meeting, DAY, False))
    assert answers() == [(DAY, False, True), (NEXT_WEEK, True, True)]

    go(schedule_id, (meeting, DAY, True))
    assert db.query(GoingDate).count() == 0

    # Only this one from now on, not every week.
    go(schedule_id, (meeting, None, False), (meeting, DAY, True))
    assert answers() == [(DAY, True, False), (NEXT_WEEK, False, False)]


def test_an_event_that_happens_once_has_one_answer(
    db, event_factory, occurrence_factory, schedule, calendar, go
):
    event = event_factory(title="Gala", start_datetime=NOW)
    occurrence_factory(event.id, NOW)
    db.commit()
    schedule_id = schedule()

    go(schedule_id, (event.id, DAY, True))
    [gala] = calendar(schedule_id)
    assert (gala["going"], gala["every"], gala["repeats"]) == (True, True, None)

    go(schedule_id, (event.id, DAY, False))
    assert not calendar(schedule_id)[0]["going"]


def test_a_meeting_posted_date_by_date_can_be_gone_to_every_week(
    db, org_factory, event_factory, occurrence_factory, schedule, calendar, go
):
    club = org_factory(name="Board Game Club", type="CLUB")

    def post(week):
        start = NOW + timedelta(weeks=week)
        event = event_factory(org=club, title="Board Games", start_datetime=start)
        occurrence_factory(event.id, start)
        db.commit()
        return event.id

    def answers():
        return [(s["repeats"], s["going"], s["every"]) for s in calendar(schedule_id)]

    schedule_id = schedule()
    first = post(0)
    go(schedule_id, (first, DAY, True))
    assert answers() == [(None, True, True)]

    post(1)
    assert answers() == [("weekly", True, False), ("weekly", False, False)]

    go(schedule_id, (first, None, True))
    post(2)
    assert answers() == [("weekly", True, True)] * 3

    go(schedule_id, (first, DAY, False))
    assert [going for _, going, _ in answers()] == [False, True, True]

    go(schedule_id, (first, None, False))
    assert answers() == [("weekly", False, False)] * 3


def test_another_section_for_one_week_or_for_good(
    add_course, occurrences, schedule, choose, calendar, going, go
):
    org = add_course("Lec", "A", "B")
    occurrences()
    schedule_id = schedule(org)
    choose(schedule_id, org, "A")
    event = {s["section"]: s["event_id"] for s in calendar(schedule_id)}

    go(schedule_id, (event["A"], DAY, False), (event["B"], DAY, True))
    assert going(schedule_id) == ["B", "Lec"]
    assert [s["section"] for s in calendar(schedule_id) if s["every"]] == ["Lec", "A"]

    go(schedule_id, (event["B"], None, True))
    assert going(schedule_id) == ["B", "Lec"]
    assert [s["section"] for s in calendar(schedule_id) if s["every"]] == ["Lec", "B"]

    assert go(schedule_id, (event["B"], None, False)).status_code == 400


def test_the_course_page_ends_a_change_for_one_week_too(
    add_course, occurrences, schedule, choose, calendar, going, go
):
    org = add_course("Lec", "A", "B", "C")
    occurrences()
    schedule_id = schedule(org)
    choose(schedule_id, org, "A")
    event = {s["section"]: s["event_id"] for s in calendar(schedule_id)}
    go(schedule_id, (event["A"], DAY, False), (event["B"], DAY, True))

    choose(schedule_id, org, "C")
    assert going(schedule_id) == ["C", "Lec"]


def test_changes_are_all_or_nothing_and_only_mine(schedule, calendar, go, meeting):
    schedule_id = schedule()

    assert go(schedule_id, (meeting, None, True), (0, None, True)).status_code == 404
    assert go(schedule_id, (meeting, None, True), user=BOB).status_code == 404
    assert go(schedule_id, (meeting, "soon", True)).status_code == 400
    assert not any(s["going"] for s in calendar(schedule_id))


@pytest.mark.parametrize(
    "days", [{}, {"start": DAY}, {"start": DAY, "end": DAY}, {"start": "x", "end": DAY}]
)
def test_a_bad_range_is_400(client, bearer, alice, days):
    response = client.get("/api/calendar/", query_string=days, headers=bearer(**ALICE))
    assert response.status_code == 400


def test_a_course_that_is_not_followed_is_there_when_asked_for(
    add_course, occurrences, schedule, calendar
):
    org = add_course("A", "B")
    schedule_id = schedule()
    occurrences()

    assert calendar(schedule_id) == []
    asked = calendar(schedule_id, course_id=org.id)
    assert {(s["section"], s["going"]) for s in asked} == {("A", False), ("B", False)}


@pytest.fixture
def posted(db, org_factory, event_factory, occurrence_factory):
    """A meeting that a club posts date by date, today and in a week."""
    club = org_factory(name="KGB", type="CLUB")

    def post(week):
        start = NOW + timedelta(weeks=week)
        event = event_factory(org=club, title="Meeting", start_datetime=start)
        occurrence_factory(event.id, start)
        return event

    events = [post(0), post(1)]
    db.commit()
    return events


def test_an_answer_stays_when_the_event_moves_to_another_day(
    schedule, calendar, go, posted, db
):
    schedule_id = schedule()
    event = posted[0]
    go(schedule_id, (event.id, DAY, True))

    event.start_datetime += timedelta(days=1)
    db.query(EventOccurrence).filter_by(event_id=event.id).update(
        {"start_datetime": event.start_datetime, "end_datetime": event.start_datetime}
    )
    db.commit()

    assert [s["going"] for s in calendar(schedule_id)] == [True, False]
    tomorrow = (NOW + timedelta(days=1)).date().isoformat()
    go(schedule_id, (event.id, tomorrow, False))
    assert [s["going"] for s in calendar(schedule_id)] == [False, False]
    assert db.query(GoingDate).count() == 0


def test_every_time_leaves_out_a_series_of_the_same_name(
    schedule,
    calendar,
    go,
    posted,
    db,
    recurrence_rule_factory,
    event_factory,
    occurrence_factory,
):
    schedule_id = schedule()
    series = event_factory(
        org=posted[0].org, title="Meeting", start_datetime=NOW, location="Online"
    )
    recurrence_rule_factory(event_id=series.id)
    occurrence_factory(series.id, NOW)
    db.commit()

    def going():
        return {s["event_id"] for s in calendar(schedule_id) if s["going"]}

    go(schedule_id, (posted[0].id, None, True))
    assert going() == {event.id for event in posted}
    go(schedule_id, (series.id, None, True), (series.id, None, False))
    assert going() == {event.id for event in posted}


def test_the_last_date_of_a_meeting_can_be_left(schedule, calendar, go, posted, db):
    schedule_id = schedule()
    go(schedule_id, (posted[0].id, None, True))
    db.delete(posted[1])
    db.commit()

    assert go(schedule_id, (posted[0].id, DAY, False)).status_code == 204
    assert [s["going"] for s in calendar(schedule_id)] == [False]


def test_a_class_saved_by_an_early_version_is_not_gone_to(
    add_course, occurrences, schedule, alice, choose, calendar, db
):
    org = add_course("A", "B")
    schedule_id = schedule(org)
    occurrences()
    old = db.query(Event).filter_by(title="15122 A").one()
    db.add(UserSavedEvent(user_id=alice.id, event_id=old.id))
    db.commit()

    choose(schedule_id, org, "B")

    going = {s["section"]: s["going"] for s in calendar(schedule_id)}
    assert going == {"A": False, "B": True}


def test_unfollowing_a_course_forgets_a_class_moved_for_one_week(
    add_course, occurrences, schedule, choose, calendar, go, client, bearer, db
):
    org = add_course("A", "B")
    schedule_id = schedule(org)
    occurrences()
    choose(schedule_id, org, "A")
    b = next(s for s in calendar(schedule_id) if s["section"] == "B")
    go(schedule_id, (b["event_id"], b["day"], True))

    client.post(
        "/api/users/remove_org_from_schedule",
        json={"schedule_id": schedule_id, "org_id": org.id},
        headers=bearer(**ALICE),
    )

    assert calendar(schedule_id) == []
