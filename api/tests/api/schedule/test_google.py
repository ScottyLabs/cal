"""What a student goes to, in their Google calendar."""

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm import sessionmaker

from app.models.event_occurrence import build_occurrences
from app.models.models import (
    Event,
    EventOccurrence,
    EventOverride,
    GoingDate,
    GoingTitle,
    Organization,
    RecurrenceExdate,
    Schedule,
    SyncedEvent,
    User,
    UserSavedEvent,
)
from app.models.schedule_sections import SOC_SOURCE_URL
from app.services.google_service import google_event_body

from ..conftest import ALICE

NEW_YORK = ZoneInfo("America/New_York")
# Noon in Pittsburgh, tomorrow.
START = datetime.combine(
    datetime.now(NEW_YORK).date() + timedelta(days=1), datetime.min.time(), NEW_YORK
) + timedelta(hours=12)


def week(n):
    return START + timedelta(weeks=n)


def connect(client):
    with client.session_transaction() as session:
        session["credentials"] = {
            "token": "t",
            "refresh_token": "r",
            "expiry": "2099-01-01T00:00:00Z",
        }


@pytest.fixture
def sync(client, google, bearer, db):
    """Syncs and answers (added, updated, removed)."""
    connect(client)

    def post(schedule_id=None, status=200, changed=False):
        db.commit()
        response = client.post(
            "/api/google/sync",
            json={"changed": changed}
            | ({"schedule_id": schedule_id} if schedule_id else {}),
            headers=bearer(**ALICE),
        )
        assert response.status_code == status, response.get_json()
        db.expire_all()
        counts = response.get_json()
        if status == 200:
            return counts["added"], counts["updated"], counts["removed"]

    return post


@pytest.fixture
def build(db):
    """Writes the dates of a series, as an import does."""

    def populate(event):
        db.flush()
        db.expire_all()
        build_occurrences(db, [event.id])
        db.commit()

    return populate


@pytest.fixture
def meeting(event_factory, recurrence_rule_factory, build):
    """A club that meets in each of four weeks, from tomorrow."""

    def create(first=START, **kwargs):
        event = event_factory(
            title="Meeting", location="GHC 4401", start_datetime=first, **kwargs
        )
        recurrence_rule_factory(
            event_id=event.id, start_datetime=first, until=first + timedelta(weeks=3)
        )
        build(event)
        return event

    return create


@pytest.fixture
def go(db, alice):
    """Goes to a whole event, or on some dates only."""

    def add(event, *dates, going=True):
        if dates:
            db.add_all(
                GoingDate(
                    user_id=alice.id, event_id=event.id, day=d.date(), going=going
                )
                for d in dates
            )
        else:
            db.add(UserSavedEvent(user_id=alice.id, event_id=event.id))
        db.commit()

    return add


@pytest.fixture
def leave(db, alice):
    def remove(event):
        db.query(UserSavedEvent).filter_by(event_id=event.id).delete()
        db.query(GoingDate).filter_by(event_id=event.id).delete()
        db.commit()

    return remove


def starts(google):
    return sorted(datetime.fromisoformat(e["start"]["dateTime"]) for e in google.events)


def left_out(event):
    return [line for line in event["recurrence"] if line.startswith("EXDATE")]


def exdate(day):
    return f"EXDATE;TZID=America/New_York:{day:%Y%m%dT%H%M%S}"


def test_sections_are_synced_and_follow_the_choice(
    add_course, build, schedule, choose, sync, google, db
):
    org = add_course("Lec 1", "A", "B")
    for event in db.query(Event).all():
        build(event)
    schedule_id = schedule(org)
    choose(schedule_id, org, "A")

    assert sync(schedule_id) == (2, 0, 0)
    assert {e["summary"] for e in google.events} == {"15-122 Lec 1", "15-122 A"}
    assert all(e["recurrence"][0].endswith("BYDAY=TU") for e in google.events)

    choose(schedule_id, org, "B")
    assert sync(schedule_id) == (1, 0, 1)
    assert {e["summary"] for e in google.events} == {"15-122 Lec 1", "15-122 B"}


def test_an_unchanged_event_costs_no_call(schedule, meeting, go, sync, google, db):
    schedule()
    event = meeting()
    go(event)
    assert sync() == (1, 0, 0)
    [before] = google.events
    before["colorId"] = "7"  # chosen by the student
    google.requests.clear()

    assert sync() == (0, 0, 0)
    assert len(google.requests) == 1  # what is in the calendar

    event.location = "GHC 6115"
    assert sync() == (0, 1, 0)
    [after] = google.events
    assert (after["id"], after["location"], after["colorId"]) == (
        before["id"],
        "GHC 6115",
        "7",
    )


def test_a_skipped_date_is_left_out(schedule, meeting, go, sync, google, db):
    schedule()
    event = meeting()
    db.add(RecurrenceExdate(rrule_id=event.recurrence_rules[0].id, exdate=week(2)))
    go(event)
    go(event, week(1), going=False)

    assert sync() == (1, 0, 0)
    assert left_out(google.events[0]) == [exdate(week(1)), exdate(week(2))]

    db.query(GoingDate).delete()
    assert sync() == (0, 1, 0)
    assert left_out(google.events[0]) == [exdate(week(2))]


def test_a_changed_date_has_its_own_time_and_place(
    schedule, meeting, go, sync, google, db, build
):
    schedule()
    event = meeting()
    go(event)
    sync()
    moved = week(1) + timedelta(hours=3)
    db.add(
        EventOverride(
            rrule_id=event.recurrence_rules[0].id,
            recurrence_date=week(1),
            new_start=moved,
            new_location="Wean 7500",
        )
    )
    build(event)

    assert sync() == (1, 1, 0)
    series, date = sorted(google.events, key=lambda e: "recurrence" not in e)
    assert left_out(series) == [exdate(week(1))]
    assert (date["summary"], date["location"]) == ("Meeting", "Wean 7500")
    assert datetime.fromisoformat(date["start"]["dateTime"]) == moved

    go(event, moved, going=False)
    assert sync() == (0, 0, 1)


def test_only_some_dates(schedule, meeting, go, leave, sync, google, db):
    schedule()
    event = meeting()
    go(event, week(1), week(3))

    assert sync() == (2, 0, 0)
    assert starts(google) == [week(1), week(3)]
    assert not any("recurrence" in e for e in google.events)

    # One of them is moved by an hour.
    occurrence = db.query(EventOccurrence).filter_by(start_datetime=week(3)).one()
    occurrence.start_datetime += timedelta(hours=1)
    occurrence.end_datetime += timedelta(hours=1)
    assert sync() == (0, 1, 0)
    assert starts(google) == [week(1), week(3) + timedelta(hours=1)]

    leave(event)
    go(event)
    assert sync() == (1, 0, 2)
    assert "recurrence" in google.events[0]


def test_a_meeting_posted_date_by_date(
    schedule,
    org_factory,
    event_factory,
    occurrence_factory,
    go,
    sync,
    google,
    alice,
    db,
):
    schedule()
    club = org_factory(name="Board Game Club", type="CLUB")
    events = [
        event_factory(org=club, title="Board Games", start_datetime=week(n))
        for n in range(3)
    ]
    for event in events:
        occurrence_factory(event.id, event.start_datetime)
    db.add(GoingTitle(user_id=alice.id, org_id=club.id, title="Board Games"))
    go(events[1], week(1), going=False)

    assert sync() == (2, 0, 0)
    assert starts(google) == [week(0), week(2)]

    go(events[2], week(2), going=False)
    assert sync() == (0, 0, 1)
    assert starts(google) == [week(0)]


def test_an_event_that_becomes_all_day(
    schedule, event_factory, occurrence_factory, go, sync, google
):
    schedule()
    event = event_factory(title="Carnival", start_datetime=START)
    occurrence_factory(event.id, START)
    go(event)
    sync()

    event.is_all_day = True

    assert sync() == (0, 1, 0)
    [carnival] = google.events
    assert carnival["start"] == {"date": START.date().isoformat()}
    assert carnival["end"] == {"date": (START.date() + timedelta(days=1)).isoformat()}


def test_a_canceled_event_is_removed(schedule, meeting, go, sync, google, db):
    schedule()
    event = meeting()
    go(event)
    sync()

    db.query(Event).filter_by(id=event.id).delete()
    db.commit()

    assert sync() == (0, 0, 1)
    assert google.events == []


def test_what_has_ended_is_left_alone(schedule, meeting, go, leave, sync, google, db):
    schedule()
    past, kept, never = meeting(), meeting(), meeting(week(-9))
    go(past)
    go(kept)
    go(never)
    assert sync() == (2, 0, 0)

    # Two months pass for one of them.
    row = db.query(SyncedEvent).filter_by(local_event_id=str(past.id)).one()
    row.end = week(-5).isoformat()
    for occurrence in db.query(EventOccurrence).filter_by(event_id=past.id):
        occurrence.start_datetime -= timedelta(weeks=9)
        occurrence.end_datetime -= timedelta(weeks=9)
    past.title = "Old meeting"
    assert sync() == (0, 0, 0)

    leave(past)
    assert sync() == (0, 0, 0)
    assert len(google.events) == 2


def test_an_event_deleted_in_google_stays_deleted_until_gone_to_again(
    schedule, meeting, go, leave, sync, google, db, build
):
    schedule()
    event = meeting()
    go(event)
    sync()
    [calendar] = google.calendars.values()
    calendar.clear()

    event.location = "GHC 6115"
    db.add(
        EventOverride(
            rrule_id=event.recurrence_rules[0].id,
            recurrence_date=week(1),
            new_location="Wean 7500",
        )
    )
    build(event)
    assert sync() == (0, 0, 0)
    assert google.events == []

    leave(event)
    sync()
    go(event)
    assert sync() == (2, 0, 0)


def test_a_calendar_deleted_in_google_is_made_again(
    schedule, meeting, go, sync, google
):
    schedule()
    go(meeting())
    sync()
    google.calendars = {"primary": {"dentist": {"id": "dentist"}}}

    assert sync() == (1, 0, 0)
    assert len(google.calendars) == 2
    assert google.calendars["primary"] == {"dentist": {"id": "dentist"}}


def test_the_students_own_events_are_not_touched(
    schedule, meeting, go, leave, sync, google
):
    schedule()
    event = meeting()
    go(event)
    sync()
    [calendar] = google.calendars.values()
    calendar["own"] = {"id": "own", "summary": "Study"}

    leave(event)

    assert sync() == (0, 0, 1)
    assert google.events == [{"id": "own", "summary": "Study"}]


def test_rows_from_before_fingerprints_are_brought_up_to_date(
    schedule, meeting, go, leave, sync, google, alice, db
):
    schedule()
    # Under way since two weeks ago.
    event, left = meeting(week(-2)), meeting(week(-2))
    go(event)
    alice.calendar_id = "calendar"
    google.calendars["calendar"] = {
        id_: {"id": id_, "summary": "Old title", "start": {}, "end": {}}
        for id_ in ("one", "twice", "left")
    }
    for google_id, local in (("one", event), ("twice", event), ("left", left)):
        db.add(
            SyncedEvent(
                user_id=alice.id,
                local_event_id=str(local.id),
                google_event_id=google_id,
                title="Old title",
                start=local.start_datetime.isoformat(),
                end=local.end_datetime.isoformat(),
            )
        )

    assert sync() == (0, 1, 2)
    assert [(e["id"], e["summary"]) for e in google.events] == [("one", "Meeting")]
    assert db.query(SyncedEvent).one().fingerprint
    assert sync() == (0, 0, 0)


@pytest.fixture
def early_copy(alice, google, db):
    """A copy in Google that an early version made."""
    alice.calendar_id = "calendar"
    google.calendars["calendar"] = {}

    def add(event):
        copy = {"id": "old", "summary": "My own title", "start": {}, "end": {}}
        google.calendars["calendar"]["old"] = copy
        db.add(
            SyncedEvent(
                user_id=alice.id,
                local_event_id=str(event.id),
                google_event_id="old",
                title=event.title,
                start=event.start_datetime.isoformat(),
                end=event.end_datetime.isoformat(),
            )
        )
        db.commit()

    return add


def test_what_the_student_wrote_on_an_early_copy_stays_until_the_event_changes(
    schedule, meeting, go, sync, google, early_copy
):
    schedule()
    event = meeting(week(-1))
    go(event)
    early_copy(event)

    assert sync() == (0, 0, 0)
    assert google.events[0]["summary"] == "My own title"

    event.location = "DH 2210"
    assert sync() == (0, 1, 0)
    assert google.events[0]["location"] == "DH 2210"


def test_an_early_copy_of_a_deleted_event_is_removed(
    schedule, meeting, sync, google, early_copy, db
):
    schedule()
    event = meeting(week(-3))
    early_copy(event)
    db.query(Event).filter_by(id=event.id).delete()

    assert sync() == (0, 0, 1)
    assert google.events == []


def test_google_has_the_schedule_that_was_changed_last(
    add_course, build, schedule, choose, sync, google, db
):
    org = add_course("A", "B")
    for event in db.query(Event).all():
        build(event)
    fall, spring = schedule(org), schedule(org)
    choose(fall, org, "A")
    choose(spring, org, "B")

    assert sync(fall) == (1, 0, 0)
    # Only looked at.
    assert sync(spring) == (0, 0, 0)
    assert sync(spring, changed=True) == (1, 0, 1)
    assert sync(fall) == (0, 0, 0)

    db.query(Schedule).filter_by(id=spring).delete()
    assert sync(fall) == (1, 0, 1)


def test_a_calendar_that_is_switched_off_leaves_google(
    schedule, event_factory, occurrence_factory, calendar_source_factory, go, sync, db
):
    schedule()
    source = calendar_source_factory()
    event = event_factory(title="Talk", start_datetime=START)
    event.calendar_source_id = source.id
    occurrence_factory(event.id, START)
    go(event)
    assert sync() == (1, 0, 0)

    source.active = False
    assert sync() == (0, 0, 1)


def test_a_batch_that_google_does_in_part_is_finished(
    schedule, meeting, go, sync, google
):
    schedule()
    for _ in range(5):
        go(meeting())
    google.batch_quotas = [2, 2]

    assert sync() == (5, 0, 0)
    assert len(google.events) == 5


def test_a_sync_that_google_stops_is_continued(schedule, meeting, go, sync, google, db):
    schedule()
    for _ in range(5):
        go(meeting())
    google.batch_quotas = [3, 0]

    sync(status=500)
    assert len(google.events) == db.query(SyncedEvent).count() == 3

    assert sync() == (2, 0, 0)
    assert len(google.events) == 5


def test_a_sync_whose_answer_was_lost_adds_nothing_twice(
    schedule, meeting, go, leave, sync, google, db
):
    schedule()
    kept, left = meeting(), meeting()
    go(kept)
    go(left)
    google.is_cut_off = True
    sync(status=500)
    assert len(google.events) == 2 and db.query(SyncedEvent).count() == 0

    google.is_cut_off = False
    leave(left)
    # The student moved one date in Google, which lists it next to its series.
    [calendar] = google.calendars.values()
    series = next(iter(calendar.values()))
    calendar["date"] = {**series, "id": "date", "recurringEventId": series["id"]}
    assert sync() == (0, 1, 1)
    assert set(calendar) == {series["id"], "date"}
    assert db.query(SyncedEvent).one().google_event_id == series["id"]


class TestTwoAtOnce:
    @pytest.fixture
    def session_factory(self, engine):
        """Really commits, because the lock has to be seen by another connection."""
        factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        with factory() as session:
            before = {
                model: set(session.scalars(session.query(model.id).statement))
                for model in (SyncedEvent, User, Organization)
            }
        yield factory
        with factory() as session:
            for model, ids in before.items():
                session.query(model).filter(model.id.not_in(ids)).delete()
            session.commit()

    def test_add_nothing_twice(
        self, auth_app, schedule, meeting, go, google, bearer, db, monkeypatch
    ):
        schedule()
        go(meeting())
        batch = google._batch

        def slow_batch(*args):
            time.sleep(0.3)
            return batch(*args)

        monkeypatch.setattr(google, "_batch", slow_batch)

        def post(_):
            client = auth_app.test_client()
            connect(client)
            return client.post("/api/google/sync", json={}, headers=bearer(**ALICE))

        with ThreadPoolExecutor(2) as pool:
            answers = [r.get_json() for r in pool.map(post, range(2))]

        assert sorted(answer["added"] for answer in answers) == [0, 1]
        assert len(google.calendars) == len(google.events) == 1
        assert db.query(SyncedEvent).count() == 1


@pytest.mark.parametrize(
    ("location", "room", "shown"),
    [
        ("Pittsburgh, Pennsylvania", None, None),
        ("Pittsburgh, Pennsylvania", "CFA ACH", "CFA ACH"),
        ("BH A51", None, "BH A51"),
    ],
)
def test_the_campus_is_not_the_room_of_a_class(event_factory, location, room, shown):
    section = event_factory(
        title="15122 A", location=location, room=room, source_url=SOC_SOURCE_URL
    )
    assert google_event_body(section)["location"] == shown
