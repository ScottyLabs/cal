"""A student with a schedule of courses. Runs on Postgres, unlike most of tests/api."""

from datetime import datetime, timedelta, timezone
from itertools import chain, count

import pytest
from sqlalchemy.orm import sessionmaker

from app.models.models import Category, Event, Schedule, ScheduleOrg
from app.models.schedule import this_semester
from app.models.schedule_sections import SOC_SOURCE_URL

from ..conftest import ALICE, BOB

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
    # A person has one for each semester. The first is that of this one.
    semesters = chain([this_semester()], (f"Fall_{year}" for year in count(40)))

    def create(*orgs):
        schedule = Schedule(user_id=alice.id, semester=next(semesters))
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
            f"/api/schedules/{schedule_id}/organizations/{org.id}/section",
            json={"semester": semester, "section": section},
            headers=bearer(**user),
        )

    return put


@pytest.fixture
def load(client, bearer):
    def get(schedule_id, **params):
        response = client.get(
            f"/api/schedule?schedule_id={schedule_id}", headers=bearer(**ALICE)
        )
        assert response.status_code == 200
        return response.get_json()["courses"][0]

    return get


@pytest.fixture
def calendar(client, bearer):
    """What the calendar shows in the days around today."""

    def get(schedule_id, **params):
        first = min(NOW, NOW - timedelta(weeks=3)).date()
        response = client.get(
            "/api/calendar",
            query_string={
                "schedule_id": schedule_id,
                "start": first.isoformat(),
                "end": (first + timedelta(days=42)).isoformat(),
                **params,
            },
            headers=bearer(**ALICE),
        )
        assert response.status_code == 200
        return response.get_json()

    return get


@pytest.fixture
def going(calendar):
    """The titles on the calendar that the student goes to."""
    return lambda schedule_id: sorted(
        s["title"].removeprefix("15122 ") for s in calendar(schedule_id) if s["going"]
    )
