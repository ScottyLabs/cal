"""What there is to search in. What a search finds is up to the browser."""

from datetime import datetime, timedelta, timezone

import pytest

NOW = datetime.now(timezone.utc)
DAY = timedelta(days=1)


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
def titles(client):
    return lambda: [e["title"] for e in client.get("/api/search").get_json()["events"]]


def test_hosts_are_clubs_and_groups_with_the_words_of_their_description(
    client, org_factory
):
    about = "We hike, sail and HIKE. Write to a@b.edu or see https://hike.example/now"
    org_factory(name="Explorers", type="CLUB", tags=["Sports"], description=about)
    org_factory(name="Athletics", type="GROUP")
    org_factory(name="15-122 Imperative Computation", type="COURSE")
    org_factory(name="Amy Lin", type="PERSON")

    hosts = client.get("/api/search").get_json()["hosts"]
    assert [host["name"] for host in hosts] == ["Athletics", "Explorers"]
    assert hosts[1]["tags"] == ["Sports"]
    assert hosts[1]["words"] == "and hike sail see write"


def test_events_are_there_once_with_their_next_date_soonest_first(
    client, titles, add_event
):
    add_event("Lindy hop", NOW + 4 * DAY)
    add_event("Dance social", NOW + 3 * DAY, NOW + 10 * DAY)
    add_event("Marathon", NOW - DAY, length=2 * DAY)
    add_event("Last year", NOW - DAY)
    assert titles() == ["Marathon", "Dance social", "Lindy hop"]


def test_classes_removed_calendars_and_what_needs_a_link_are_left_out(
    titles, add_event, calendar_source_factory, category_factory, org_factory
):
    org = org_factory(name="Tutors")
    category = category_factory(org_id=org.id)
    removed = calendar_source_factory(org=org, category=category, active=False)
    add_event("15122 Lec 1", NOW + DAY, kind="class")
    add_event(
        "Old review",
        NOW + DAY,
        org=org,
        category=category,
        calendar_source_id=removed.id,
    )
    add_event("Secret", NOW + DAY, is_listed=False)
    add_event("Review", NOW + DAY)
    assert titles() == ["Review"]
