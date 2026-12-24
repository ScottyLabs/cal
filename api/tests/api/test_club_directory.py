from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import event

from app.models.models import CalendarSource, Event

NOW = datetime.now(timezone.utc)
DAY = timedelta(days=1)


@pytest.fixture
def add_club(db, org_factory, category_factory, event_factory, occurrence_factory):
    def add(name, *days, labels=None, type="CLUB"):
        org = org_factory(name=name, type=type)
        category = category_factory(org_id=org.id)
        for n in days:
            row = event_factory(
                org=org,
                category=category,
                title=f"{name} {n}",
                start_datetime=NOW + n * DAY,
                description=labels,
                user_edited=None,
            )
            occurrence_factory(row.id, NOW + n * DAY)
        db.commit()
        return org.id

    return add


@pytest.fixture
def directory(client):
    def get():
        response = client.get("/api/organizations/clubs")
        assert response.status_code == 200
        return response.get_json()

    return get


def days_away(club_date):
    start = datetime.fromisoformat(club_date["start_datetime"])
    return round((start.replace(tzinfo=timezone.utc) - NOW) / DAY)


def test_clubs_with_something_scheduled_come_first_then_by_name(directory, add_club):
    add_club("zebra club")
    add_club("Chess", -3)
    add_club("Later", 9, -1)
    add_club("Sooner", 5, 2, -7, -2)
    add_club("15-122 Imperative", 1, type="COURSE")

    clubs = directory()

    assert [club["name"] for club in clubs] == [
        "Sooner",
        "Later",
        "Chess",
        "zebra club",
    ]
    sooner, _, chess, zebra = clubs
    assert (days_away(sooner["next"]), days_away(sooner["last"])) == (2, -2)
    assert sooner["next"]["event_timezone"] == "America/New_York"
    assert sooner["next"]["is_all_day"] is False
    assert (chess["next"], days_away(chess["last"])) == (None, -3)
    assert (zebra["next"], zebra["last"], zebra["topics"]) == (None, None, [])


def test_events_long_past_say_nothing(directory, add_club):
    add_club("Dormant", -400)
    assert directory()[0]["last"] is None


def test_events_of_a_switched_off_calendar_are_left_out(
    directory, world, db, occurrence_factory
):
    db.get(Event, world["ev1"]).calendar_source_id = world["cs1"]
    db.get(CalendarSource, world["cs1"]).active = False
    occurrence_factory(world["ev1"], NOW + DAY)
    db.commit()

    assert [club["next"] for club in directory()] == [None, None]


def test_topics_are_what_most_events_are_labeled_with(client, directory, add_club):
    org_id = add_club("Dancers", 1, 2, labels="Dance, Free Food, Sports / Recreation")

    assert directory()[0]["topics"] == ["Dance", "Sports"]
    summary = client.get(f"/api/organizations/{org_id}/summary").get_json()
    assert summary["topics"] == ["Dance", "Sports"]


def test_the_number_of_queries_does_not_grow_with_the_clubs(
    directory, add_club, session_factory
):
    queries = []
    engine = session_factory.kw["bind"]
    event.listen(engine, "before_cursor_execute", lambda *args: queries.append(args[2]))

    add_club("One", 1, -1, labels="Art")
    queries.clear()
    directory()
    for_one = len(queries)
    for n in range(5):
        add_club(f"Club {n}", 1, -1, labels="Art")
    queries.clear()
    directory()

    assert len(queries) == for_one
