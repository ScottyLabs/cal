from datetime import date, datetime, timedelta, timezone

import pytest
from icalendar import Calendar

from app.models.models import GoingDate, UserSavedEvent

from ..conftest import ALICE, BOB


@pytest.fixture
def share(client, bearer):
    def share(schedule_id, who=ALICE, method="POST"):
        path = f"/api/schedules/{schedule_id}/feed"
        return client.open(path, method=method, headers=bearer(**who))

    return share


@pytest.fixture
def feed(client, share):
    """What another calendar app gets, without signing in."""

    def feed(schedule_id):
        token = share(schedule_id).get_json()["token"]
        return client.get(f"/api/feeds/{token}.ics")

    return feed


def test_a_feed_has_the_dates_the_student_goes_to(
    db,
    alice,
    schedule,
    event_factory,
    recurrence_rule_factory,
    occurrence_factory,
    feed,
):
    start = datetime(2026, 11, 5, 22, tzinfo=timezone.utc)
    meeting = event_factory(title="Meeting", location="GHC 4401", start_datetime=start)
    recurrence_rule_factory(event_id=meeting.id)
    for week in range(3):
        occurrence_factory(meeting.id, start + timedelta(weeks=week))
    # Midnight to midnight in Pittsburgh, two days long.
    hackathon = event_factory(title="Hackathon", is_all_day=True)
    midnight = datetime(2026, 11, 7, 5, tzinfo=timezone.utc)
    occurrence_factory(hackathon.id, midnight, timedelta(days=2))
    occurrence_factory(event_factory(title="Not going").id, start)
    db.add_all(
        UserSavedEvent(user_id=alice.id, event_id=event.id)
        for event in (meeting, hackathon)
    )
    skipped = date(2026, 11, 12)
    db.add(GoingDate(user_id=alice.id, event_id=meeting.id, day=skipped, going=False))

    response = feed(schedule())

    assert response.status_code == 200
    assert response.mimetype == "text/calendar"
    events = Calendar.from_ical(response.data).walk("VEVENT")
    assert [(str(e["summary"]), e["dtstart"].dt) for e in events] == [
        ("Meeting", start),
        ("Hackathon", date(2026, 11, 7)),
        ("Meeting", start + timedelta(weeks=2)),
    ]
    assert events[0]["location"] == "GHC 4401"
    assert events[1]["dtend"].dt == date(2026, 11, 9)


def test_only_its_owner_shares_a_schedule(schedule, share):
    mine = schedule()
    assert share(mine, BOB).status_code == 404
    assert share(mine, BOB, "DELETE").status_code == 404


def test_a_link_stays_the_same_until_it_is_turned_off(client, schedule, share):
    mine = schedule()
    first, again = (share(mine).get_json()["token"] for _ in range(2))
    assert first == again
    assert client.get(f"/api/feeds/{first}.ics").status_code == 200

    assert share(mine, method="DELETE").status_code == 204
    assert client.get(f"/api/feeds/{first}.ics").status_code == 404
    assert share(mine).get_json()["token"] != first


def test_nobody_reads_a_schedule_without_a_link(client, schedule):
    schedule()
    for token in ("None", "null", "x"):
        assert client.get(f"/api/feeds/{token}.ics").status_code == 404


def test_another_section_is_there_the_next_time(schedule, add_course, choose, feed):
    org = add_course("A", "B")
    mine = schedule(org)

    def classes():
        events = Calendar.from_ical(feed(mine).data).walk("VEVENT")
        return {str(e["summary"]) for e in events}, {str(e["uid"]) for e in events}

    choose(mine, org, "A")
    assert b"X-PUBLISHED-TTL:PT4H" in feed(mine).data and b"::" not in feed(mine).data
    names, ids = classes()
    assert names == {"15-122 A"} and classes() == (names, ids)
    choose(mine, org, "B")
    assert classes()[0] == {"15-122 B"}


def test_what_is_over_for_long_is_left_out(
    db, alice, schedule, event_factory, occurrence_factory, feed
):
    now = datetime.now(timezone.utc)
    for days in (200, 20):
        event = event_factory(title=f"{days} days ago")
        occurrence_factory(event.id, now - timedelta(days=days))
        db.add(UserSavedEvent(user_id=alice.id, event_id=event.id))
    db.commit()
    [event] = Calendar.from_ical(feed(schedule()).data).walk("VEVENT")
    assert event["summary"] == "20 days ago"


def test_an_event_says_whose_it_is_and_where_its_page_is(
    db, alice, schedule, event_factory, occurrence_factory, feed
):
    start = datetime.now(timezone.utc).replace(microsecond=0) + timedelta(days=3)
    event = event_factory(
        title="Tea",
        description="Bring a cup.",
        location="See TartanConnect",
        is_listed=False,
        link_key="5f0c",
    )
    was = start - timedelta(days=1)
    occurrence_factory(event.id, start, timedelta(0)).moved_from = was
    db.add(UserSavedEvent(user_id=alice.id, event_id=event.id))
    db.commit()

    [tea] = Calendar.from_ical(feed(schedule()).data).walk("VEVENT")

    page = f"http://localhost:3000/events/{event.id}-5f0c"
    assert tea["description"] == (f"Bring a cup.\n\nHosted by {event.org.name}\n{page}")
    assert "location" not in tea and "dtend" not in tea
    # As before it moved, so that the app moves it too.
    assert tea["uid"] == f"{event.id}-{was:%Y%m%dT%H%M}@cal.scottylabs.org"
