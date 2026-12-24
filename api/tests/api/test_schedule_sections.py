"""Which class sections a schedule shows. Runs on Postgres, unlike most of tests/api."""

from datetime import datetime, timedelta, timezone

import pytest
from icalendar import Calendar
from sqlalchemy import event as sa_event
from sqlalchemy.orm import sessionmaker

from app.models.models import Category, Event, Schedule, ScheduleOrg
from app.models.schedule_sections import SOC_SOURCE_URL

from .conftest import ALICE, BOB

NOW = datetime.now(timezone.utc).replace(hour=15, minute=0, second=0, microsecond=0)
PITTSBURGH = "Pittsburgh, Pennsylvania"
DOHA = "Doha, Qatar"


@pytest.fixture
def session_factory(engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        yield sessionmaker(
            bind=connection,
            autoflush=False,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        transaction.rollback()


@pytest.fixture
def add_course(
    db, org_factory, category_factory, event_factory, recurrence_rule_factory
):
    """A course with these sections: a name, or the arguments of add_section. They meet weekly from today."""

    def add_section(org, name, location=PITTSBURGH, semester="Spring_27", weeks=10):
        category = db.query(Category).filter_by(org_id=org.id).first()
        start = min(NOW, NOW + timedelta(weeks=weeks - 1))
        event = event_factory(
            org=org,
            category=category,
            title=f"15122 {name}",
            location=location,
            semester=semester,
            start_datetime=start,
            source_url=SOC_SOURCE_URL,
        )
        recurrence_rule_factory(
            event_id=event.id, by_day=["TU"], until=NOW + timedelta(weeks=weeks)
        )
        return event

    def add(*sections, name="15-122 Principles"):
        org = org_factory(name=name, type="COURSE")
        category_factory(org_id=org.id, name="Lectures")
        for section in sections:
            add_section(org, *([section] if isinstance(section, str) else section))
        db.commit()
        return org

    add.section = add_section
    return add


@pytest.fixture
def occurrences(db, occurrence_factory):
    """One occurrence of every event."""

    def create():
        for event in db.query(Event).all():
            occurrence_factory(event.id, event.start_datetime)
        db.commit()

    return create


@pytest.fixture
def alice(db, user_factory):
    user = user_factory(email=ALICE["email"], oidc_sub=ALICE["sub"])
    user_factory(email=BOB["email"], oidc_sub=BOB["sub"])
    db.commit()
    return user


@pytest.fixture
def schedule(db, alice):
    def create(*orgs):
        schedule = Schedule(user_id=alice.id, name="Spring")
        db.add(schedule)
        db.flush()
        for org in orgs:
            db.add(ScheduleOrg(schedule_id=schedule.id, org_id=org.id))
        db.commit()
        return schedule.id

    return create


@pytest.fixture
def choose(client, bearer):
    def put(schedule_id, org, section, semester="Spring_27", user=ALICE):
        return client.put(
            f"/api/schedule/{schedule_id}/courses/{org.id}/section",
            json={"semester": semester, "section": section},
            headers=bearer(**user),
        )

    return put


@pytest.fixture
def load(client, bearer):
    def get(schedule_id):
        response = client.get(
            f"/api/schedule/?schedule_id={schedule_id}", headers=bearer(**ALICE)
        )
        assert response.status_code == 200
        return response.get_json()["courses"][0]

    return get


def shown(course):
    return sorted(
        event["title"].removeprefix("15122 ")
        for events in course["events"].values()
        for event in events
    )


def state(course, semester="Spring_27"):
    term = next(term for term in course["terms"] if term["semester"] == semester)
    return term["chosen"], term["needs"], term["missing"]


@pytest.mark.parametrize(
    ("sections", "chosen", "needs"),
    [
        (["A"], ["A"], None),
        (["Lec", "A"], ["Lec", "A"], None),
        # Everyone in the course has the one lecture.
        (["Lec", "A", "B"], ["Lec"], "section"),
        (["A", "B"], [], "section"),
        (["Lec 1", "Lec 2", "A"], ["A"], "lecture"),
        (["Lec 1", "Lec 2", "A", "B"], [], "section"),
        # The lecture depends on the campus.
        (["Lec 1", "A", ("Lec 3", DOHA), ("W", DOHA)], [], "section"),
    ],
)
def test_before_a_choice_only_what_is_certain_is_shown(
    add_course, occurrences, schedule, load, sections, chosen, needs
):
    schedule_id = schedule(add_course(*sections))
    occurrences()

    course = load(schedule_id)

    assert state(course) == (chosen, needs, [])
    assert shown(course) == sorted(chosen)


def test_a_choice_shows_its_lecture_and_section_and_the_other_events(
    db, add_course, event_factory, occurrences, schedule, choose, load
):
    org = add_course("Lec 1", "Lec 2", "A", "B", ("Lec 3", DOHA), ("W", DOHA))
    category = db.query(Category).filter_by(org_id=org.id).one()
    event_factory(org=org, category=category, title="Office hours", start_datetime=NOW)
    occurrences()
    schedule_id = schedule(org)

    assert choose(schedule_id, org, "B").status_code == 200
    assert state(load(schedule_id)) == (["B"], "lecture", [])

    choose(schedule_id, org, "Lec 2")
    course = load(schedule_id)
    assert state(course) == (["Lec 2", "B"], None, [])
    assert shown(course) == ["B", "Lec 2", "Office hours"]

    choose(schedule_id, org, "A")
    assert state(load(schedule_id)) == (["Lec 2", "A"], None, [])

    # Doha has one lecture, so it comes with the section.
    choose(schedule_id, org, "W")
    assert shown(load(schedule_id)) == ["Lec 3", "Office hours", "W"]


def test_sections_are_listed_with_their_times(add_course, schedule, load):
    schedule_id = schedule(add_course("B", "Lec 1", "AA", "A"))

    [term] = load(schedule_id)["terms"]

    assert [section["name"] for section in term["sections"]] == [
        "Lec 1",
        "A",
        "B",
        "AA",
    ]
    assert term["sections"][1] | {"first_day": None, "last_day": None} == {
        "name": "A",
        "is_lecture": False,
        "location": PITTSBURGH,
        "event_timezone": "America/New_York",
        "first_day": None,
        "last_day": None,
        "meetings": [
            {
                "days": ["TU"],
                "start_datetime": NOW.isoformat(),
                "end_datetime": (NOW + timedelta(hours=2)).isoformat(),
            }
        ],
    }


def test_the_choice_survives_a_new_import(
    db, add_course, occurrences, schedule, choose, load
):
    org = add_course("Lec", "A", "B")
    schedule_id = schedule(org)
    choose(schedule_id, org, "B")

    db.query(Event).delete()
    for name in ("B", "Lec", "A"):
        add_course.section(org, name)
    db.commit()
    occurrences()

    assert shown(load(schedule_id)) == ["B", "Lec"]


def test_a_section_that_is_gone_is_named_and_nothing_takes_its_place(
    db, add_course, occurrences, schedule, choose, load
):
    org = add_course("Lec", "A", "B")
    schedule_id = schedule(org)
    choose(schedule_id, org, "B")
    db.query(Event).filter(Event.title == "15122 B").delete()
    db.commit()
    occurrences()

    course = load(schedule_id)
    assert state(course) == (["Lec"], "section", ["B"])
    assert shown(course) == ["Lec"]

    choose(schedule_id, org, "A")
    assert state(load(schedule_id)) == (["Lec", "A"], None, [])


def test_a_choice_is_for_one_semester(add_course, occurrences, schedule, choose, load):
    org = add_course(
        "A", "B", ("A", PITTSBURGH, "Fall_27"), ("B", PITTSBURGH, "Fall_27")
    )
    occurrences()
    schedule_id = schedule(org)
    assert state(load(schedule_id), "Fall_27") == ([], "section", [])

    choose(schedule_id, org, "A")

    course = load(schedule_id)
    assert state(course) == (["A"], None, [])
    assert state(course, "Fall_27") == ([], None, [])
    assert len(shown(course)) == 1

    choose(schedule_id, org, "B", "Fall_27")
    course = load(schedule_id)
    assert state(course) == (["A"], None, [])
    assert state(course, "Fall_27") == (["B"], None, [])

    choose(schedule_id, org, None)
    assert shown(load(schedule_id)) == ["B"]


def test_a_semester_that_ended_is_not_offered_but_keeps_its_choice(
    db, add_course, occurrences, schedule, load
):
    org = add_course(
        ("A", PITTSBURGH, "Fall_26", -2), ("B", PITTSBURGH, "Fall_26", -2), "A", "B"
    )
    occurrences()
    schedule_id = schedule(org)
    link = db.query(ScheduleOrg).filter_by(schedule_id=schedule_id).one()
    link.sections = {"Fall_26": ["B"]}
    db.commit()

    course = load(schedule_id)

    assert [term["semester"] for term in course["terms"]] == ["Spring_27"]
    assert shown(course) == ["B"]


def test_the_export_follows_the_choice(
    client, bearer, add_course, occurrences, schedule, choose
):
    org = add_course("Lec", "A", "B")
    occurrences()
    schedule_id = schedule(org)
    choose(schedule_id, org, "B")

    response = client.get(
        f"/api/schedule/export?schedule_id={schedule_id}", headers=bearer(**ALICE)
    )

    events = Calendar.from_ical(response.data).walk("VEVENT")
    assert sorted(str(event["summary"]) for event in events) == ["15122 B", "15122 Lec"]


def test_choosing_adds_the_course_and_only_to_this_schedule(
    add_course, occurrences, schedule, choose, load
):
    org = add_course("A", "B")
    occurrences()
    other = schedule(org)
    mine = schedule()

    choose(mine, org, "B")

    assert state(load(mine)) == (["B"], None, [])
    assert state(load(other)) == ([], "section", [])


def test_choosing_keeps_the_courses_in_the_order_they_were_added(
    client, bearer, add_course, schedule, choose
):
    courses = [add_course("A", "B", name=name) for name in ("One", "Two", "Three")]
    schedule_id = schedule(*courses)

    choose(schedule_id, courses[0], "B")
    choose(schedule_id, courses[1], "A")

    response = client.get(
        f"/api/schedule/?schedule_id={schedule_id}", headers=bearer(**ALICE)
    )
    assert [course["name"] for course in response.get_json()["courses"]] == [
        "One",
        "Two",
        "Three",
    ]


def test_bad_choices_change_nothing(db, add_course, schedule, choose, load):
    org = add_course("A", "B")
    schedule_id = schedule(org)

    assert choose(schedule_id, org, "A", user=BOB).status_code == 404
    assert choose(0, org, "A").status_code == 404
    assert choose(schedule_id, org, "Z").status_code == 400
    assert choose(schedule_id, org, ["A"]).status_code == 400
    assert choose(schedule_id, org, "A", "Fall_30").status_code == 404

    assert db.query(ScheduleOrg).one().sections is None


def test_signed_out_users_cannot_choose(client, add_course):
    org = add_course("A")
    response = client.put(
        f"/api/schedule/1/courses/{org.id}/section",
        json={"semester": "Spring_27", "section": "A"},
    )
    assert response.status_code == 401


def test_the_number_of_queries_does_not_grow_with_the_schedule(
    engine, add_course, occurrences, schedule, load
):
    orgs = [add_course("Lec", "A", "B", name=f"15-12{n} Principles") for n in range(5)]
    occurrences()
    schedules = [schedule(orgs[0]), schedule(*orgs)]
    counts = []

    def count(*args):
        counts[-1] += 1

    sa_event.listen(engine, "before_cursor_execute", count)
    try:
        for schedule_id in schedules:
            counts.append(0)
            load(schedule_id)
    finally:
        sa_event.remove(engine, "before_cursor_execute", count)

    assert 0 < counts[0] == counts[1]
