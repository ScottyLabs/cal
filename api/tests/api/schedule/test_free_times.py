"""When the followers of a club are free, as only the people who run it see it."""

from datetime import date, datetime, time, timedelta

import pytest

from app.models.models import GoingDate, Schedule, ScheduleOrg, UserSavedEvent
from app.models.schedule_sections import SOC_SOURCE_URL
from app.utils.date import DEFAULT_TZ

from ..conftest import ALICE, BOB

SUNDAY = date(2027, 1, 31)
TUESDAY = SUNDAY + timedelta(days=2)
HOUR = 4


def at(day: date, hour: int, minute=0):
    return datetime.combine(day, time(hour, minute), DEFAULT_TZ)


@pytest.fixture
def club(db, alice, org_factory, category_factory, admin_factory):
    club = org_factory(name="KGB", type="CLUB")
    category_factory(org_id=club.id, name="Meetings")
    admin_factory(user=alice, org=club)
    db.commit()
    return club


@pytest.fixture
def follow(db, club, user_factory):
    """People who follow the club, and these courses with these sections."""

    def add(n, **sections):
        people = []
        for _ in range(n):
            user = user_factory(email=f"{id(sections)}{len(people)}@andrew.cmu.edu")
            schedule = Schedule(user_id=user.id, semester="Spring_27")
            db.add(schedule)
            db.flush()
            db.add(ScheduleOrg(schedule_id=schedule.id, org_id=club.id))
            for org_id, names in sections.items():
                db.add(
                    ScheduleOrg(
                        schedule_id=schedule.id,
                        org_id=int(org_id.removeprefix("org")),
                        sections={"Spring_27": names},
                    )
                )
            people.append(user)
        db.commit()
        return people

    return add


@pytest.fixture
def ask(client, bearer, club):
    def get(minutes=60, user=ALICE, start=SUNDAY.isoformat()):
        return client.get(
            f"/api/organizations/{club.id}/free-times",
            query_string={"start": start, "minutes": minutes},
            headers=bearer(**user),
        )

    return get


def test_counts_classes_and_events_and_the_dates_that_differ(
    db,
    follow,
    ask,
    add_course,
    event_factory,
    recurrence_rule_factory,
    occurrence_factory,
):
    course = add_course()
    for name, hour in (("A", 10), ("B", 11)):
        section = event_factory(
            org=course,
            title=f"15122 {name}",
            semester="Spring_27",
            location="Pittsburgh, Pennsylvania",
            source_url=SOC_SOURCE_URL,
            start_datetime=at(TUESDAY, hour),
        )
        recurrence_rule_factory(event_id=section.id, by_day=["TU"])
        occurrence_factory(section.id, at(TUESDAY, hour), timedelta(minutes=50))
    game = event_factory(title="Game", start_datetime=at(TUESDAY, 18, 30))
    recurrence_rule_factory(event_id=game.id, by_day=["TU"])
    occurrence_factory(game.id, at(TUESDAY, 18, 30), timedelta(hours=2))

    in_a = follow(6, **{f"org{course.id}": ["A"]})
    follow(5, **{f"org{course.id}": ["B"]})
    for user in in_a[:3]:
        db.add(UserSavedEvent(user_id=user.id, event_id=game.id))
    # One of them skips it this week.
    db.add(GoingDate(user_id=in_a[0].id, event_id=game.id, day=TUESDAY, going=False))
    db.commit()

    found = ask().get_json()
    # Eleven, to the nearest five, like all of these.
    assert found["followers"] == 10
    busy, free = found["busy"][2], found["free"][2]
    assert [busy[h * HOUR] for h in (9, 10, 11, 12, 18, 19, 20)] == [
        0,
        5,
        5,
        0,
        0,
        0,
        0,
    ]
    # A class of 50 minutes takes the quarter of an hour that it ends in.
    assert busy[10 * HOUR + 3] == 5
    # Free for the whole hour, not only at its start.
    assert free[9 * HOUR] == 10
    assert free[9 * HOUR + 1] == 5
    assert free[10 * HOUR + 2] == 0
    assert free[18 * HOUR] == 10
    assert ask(minutes=30).get_json()["free"][2][18 * HOUR] == 10
    assert sum(found["busy"][3]) == 0


def test_says_nothing_about_a_few_people(follow, ask):
    follow(9)
    assert ask().get_json() is None
    follow(1)
    assert ask().get_json()["followers"] == 10


def test_is_only_for_the_people_who_run_it(client, club, ask):
    assert ask(user=BOB).status_code == 403
    assert client.get(f"/api/organizations/{club.id}/free-times").status_code == 401


@pytest.mark.parametrize("bad", [{"minutes": 0}, {"minutes": 1441}, {"start": "x"}])
def test_needs_a_day_and_a_length(ask, bad):
    assert ask(**bad).status_code == 400
