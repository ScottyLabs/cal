"""GET /api/events/, against Postgres because the date filter needs its timezones."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm import sessionmaker

from app.api.events import SOC_SOURCE_URL
from app.models.models import EventTag, Tag

NOW = datetime.now(timezone.utc)
DAY = timedelta(days=1)
WEEK = timedelta(weeks=1)


@pytest.fixture
def session_factory(engine):
    connection = engine.connect()
    transaction = connection.begin()
    yield sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
    transaction.rollback()
    connection.close()


@pytest.fixture
def add_event(db, event_factory, occurrence_factory):
    def add(title, *starts, length=timedelta(hours=1), **kwargs):
        event = event_factory(title=title, start_datetime=starts[0], **kwargs)
        for start in starts:
            occurrence_factory(event.id, start, length)
        db.commit()
        return event.id

    return add


@pytest.fixture
def add_class(add_event):
    def add(title, *starts, **kwargs):
        return add_event(
            title, *starts, event_type="ACADEMIC", source_url=SOC_SOURCE_URL, **kwargs
        )

    return add


@pytest.fixture
def listing(client):
    def get(**params):
        resp = client.get("/api/events/", query_string=params)
        assert resp.status_code == 200, resp.get_json()
        return resp.get_json()

    return get


def titles(body):
    return [e["title"] for e in body["events"]]


def test_lists_the_next_occurrence_of_each_event_soonest_first(listing, add_event):
    add_event("Weekly", NOW - WEEK, NOW + 2 * DAY, NOW + 9 * DAY)
    add_event("Tomorrow", NOW + DAY)
    add_event("Over", NOW - DAY)

    body = listing()

    assert titles(body) == ["Tomorrow", "Weekly"]
    assert body["total"] == 2
    weekly = body["events"][1]
    assert datetime.fromisoformat(weekly["start_datetime"]) == NOW + 2 * DAY
    assert datetime.fromisoformat(weekly["end_datetime"]) == NOW + 2 * DAY + timedelta(
        hours=1
    )


def test_a_series_posted_as_separate_events_is_one_row_until_a_date_is_picked(
    listing, add_event, org_factory
):
    club = org_factory(name="Board Games")
    first = add_event("Meeting", NOW + DAY, org=club)
    second = add_event("Meeting", NOW + DAY + WEEK, org=club)
    other = add_event("Meeting", NOW + 2 * DAY, org=org_factory(name="Chess"))

    assert [e["id"] for e in listing()["events"]] == [first, other]
    assert listing()["total"] == 2
    assert [e["id"] for e in listing(term="board")["events"]] == [first]
    next_date = (NOW + DAY + WEEK).astimezone(ZoneInfo("America/New_York")).date()
    assert [e["id"] for e in listing(date=next_date)["events"]] == [second]


def test_date_matches_every_day_an_event_happens(listing, add_event):
    monday = datetime(2026, 2, 2, 17, tzinfo=timezone.utc)
    add_event("Weekly", monday, monday + WEEK, monday + 2 * WEEK)
    add_event("Hackathon", monday + 5 * DAY, length=DAY)
    add_event("Merch sale", monday - 30 * DAY, length=36 * DAY)

    assert titles(listing(date="2026-02-02")) == ["Weekly", "Merch sale"]
    [found] = listing(date="2026-02-09")["events"]
    assert found["title"] == "Weekly"
    assert datetime.fromisoformat(found["start_datetime"]) == monday + WEEK
    assert titles(listing(date="2026-02-10")) == []
    assert titles(listing(date="2026-02-07")) == ["Hackathon", "Merch sale"]
    assert titles(listing(date="2026-02-08")) == ["Merch sale", "Hackathon"]


@pytest.mark.parametrize("zone", ["America/New_York", "Asia/Qatar"])
def test_date_is_the_day_in_the_events_timezone(listing, add_event, zone):
    for hour in (0, 23):
        start = datetime(2026, 2, 2, hour, 30, tzinfo=ZoneInfo(zone))
        add_event(
            f"At {hour}", start, length=timedelta(minutes=30), event_timezone=zone
        )

    assert sorted(titles(listing(date="2026-02-02"))) == ["At 0", "At 23"]
    assert listing(date="2026-02-01")["total"] == 0
    assert listing(date="2026-02-03")["total"] == 0


def test_class_sections_do_not_bury_other_events(listing, add_event, add_class):
    add_class("15210 A", NOW + DAY)
    add_event("Office hours for 15210", NOW + 2 * DAY, event_type="ACADEMIC")
    add_event("Untyped", NOW + 3 * DAY, event_type=None)

    assert titles(listing()) == ["Office hours for 15210", "Untyped"]
    assert titles(listing(term="15210")) == ["Office hours for 15210", "15210 A"]
    assert titles(listing(event_type="ACADEMIC")) == [
        "15210 A",
        "Office hours for 15210",
    ]


@pytest.mark.parametrize("term", ["TITLE", "room 7", "about", "host", "100%"])
def test_search_covers_title_location_description_and_org(
    listing, add_event, org_factory, term
):
    add_event("A title", NOW + DAY, location="Room 7")
    add_event("B", NOW + DAY, description="All about it, 100% free")
    add_event("C", NOW + DAY, org=org_factory(name="The Host"))
    expected = {"TITLE": "A title", "room 7": "A title", "host": "C"}

    assert titles(listing(term=term)) == [expected.get(term, "B")]


def test_tag_filter(listing, add_event, db):
    tagged = add_event("Tagged", NOW + DAY)
    add_event("Untagged", NOW + DAY)
    tags = [Tag(name="food"), Tag(name="free")]
    db.add_all(tags)
    db.flush()
    db.add_all(EventTag(event_id=tagged, tag_id=t.id) for t in tags)
    db.commit()

    body = listing(tags=f"{tags[0].id},{tags[1].id}")
    assert titles(body) == ["Tagged"]
    assert body["total"] == 1


def test_pages_cover_every_event_once(listing, add_event):
    for n in range(5):
        add_event(f"Event {n}", NOW + DAY)

    pages = [listing(page=n, limit=2) for n in (1, 2, 3)]
    assert [t for page in pages for t in titles(page)] == [
        f"Event {n}" for n in range(5)
    ]
    assert {page["total"] for page in pages} == {5}


def test_returns_what_a_card_needs(listing, add_event, org_factory):
    org = org_factory(name="ScottyLabs")
    add_event("Demo", NOW + DAY, org=org, source_url="https://example.test/rsvp")

    [event] = listing()["events"]
    assert event["org"] == "ScottyLabs"
    assert event["org_id"] == org.id
    assert event["source_url"] == "https://example.test/rsvp"
    assert event["event_timezone"] == "America/New_York"


@pytest.mark.parametrize(
    "query, message",
    [
        ("tags=abc", "tags must be comma-separated integers"),
        ("tags=1,,2", "tags must be comma-separated integers"),
        ("date=notadate", "date must be YYYY-MM-DD"),
        ("page=x", "page and limit must be integers"),
        ("page=0", "page starts at 1 and limit is 1 to 100"),
        ("limit=101", "page starts at 1 and limit is 1 to 100"),
    ],
)
def test_bad_parameters_are_rejected(client, query, message):
    resp = client.get(f"/api/events/?{query}")
    assert resp.status_code == 400
    assert resp.get_json() == {"error": message}


def test_empty_parameters_mean_no_filter(listing, add_event):
    add_event("Event", NOW + DAY)
    assert listing(term="", tags="", date="", event_type="")["total"] == 1
