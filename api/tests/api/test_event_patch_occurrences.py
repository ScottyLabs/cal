"""Adding or editing an event changes what the calendar shows. Runs on Postgres: SQLite has no arrays or timezone-aware datetimes."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm import sessionmaker

from app.models.event_occurrence import regenerate_event_occurrences_by_event_ids
from app.models.models import (
    Category,
    Event,
    EventOccurrence,
    EventOverride,
    Organization,
    RecurrenceExdate,
    RecurrenceRule,
    UserSavedEvent,
)
from app.services.ical import import_ical_feed_using_helpers
from tests.api.conftest import BOB

NY = ZoneInfo("America/New_York")
UTC = ZoneInfo("UTC")
# A Monday, two weeks before the clocks change on March 14.
START = datetime(2027, 3, 1, 10, 0, tzinfo=NY)


@pytest.fixture
def session_factory(engine):
    connection = engine.connect()
    transaction = connection.begin()
    yield sessionmaker(
        bind=connection,
        autoflush=False,
        join_transaction_mode="create_savepoint",
    )
    transaction.rollback()
    connection.close()


@pytest.fixture
def make_event(db, world, event_factory):
    def _make(rule=None, **fields):
        event = event_factory(
            org=db.get(Organization, world["org1"]),
            category=db.get(Category, world["cat1"]),
            **{
                "title": "Office hours",
                "location": "GHC 4401",
                "start_datetime": START,
                "end_datetime": START + timedelta(hours=1),
                **fields,
            },
        )
        if rule is not None:
            db.add(
                RecurrenceRule(
                    event_id=event.id,
                    start_datetime=event.start_datetime,
                    interval=1,
                    **{"frequency": "WEEKLY", "by_day": ["MO"], **rule},
                )
            )
            db.flush()
        regenerate_event_occurrences_by_event_ids(db, [event.id])
        db.commit()
        return event.id

    return _make


@pytest.fixture
def patch(client, bearer):
    def _patch(event_id, updated_event, **rest):
        return client.patch(
            f"/api/events/{event_id}",
            json={"updated_event": updated_event, **rest},
            headers=bearer(**BOB),
        )

    return _patch


@pytest.fixture
def shown(client, world):
    """What the org page and the calendar show: (local start, minutes, title, location)."""

    def _shown(event_id, tz=NY):
        events = client.get(f"/api/organizations/org/{world['org1']}").get_json()[
            "events"
        ]
        rows = [
            (
                datetime.fromisoformat(o["start_datetime"]).astimezone(tz),
                datetime.fromisoformat(o["end_datetime"]),
                o["title"],
                o["location"],
            )
            for occurrences in events.values()
            for o in occurrences
            if o["event_id"] == event_id
        ]
        return [
            (s.strftime("%m-%d %H:%M"), (e - s).seconds // 60, title, location)
            for s, e, title, location in sorted(rows)
        ]

    return _shown


def _iso(dt):
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _dates(rows):
    return [r[0] for r in rows]


def _rule_id(db, event_id):
    return db.query(RecurrenceRule.id).filter_by(event_id=event_id).scalar()


def test_one_time_event_as_the_web_sends_it(
    client, world, db, make_event, patch, shown
):
    event_id = make_event()
    db.add(
        UserSavedEvent(user_id=world["alice"], event_id=event_id, google_event_id="g-1")
    )
    db.commit()

    # The body ModalEventUpdate.tsx builds.
    resp = patch(
        event_id,
        {
            "id": event_id,
            "title": "Review session",
            "start_datetime": _iso(START + timedelta(days=1, hours=3)),
            "end_datetime": _iso(START + timedelta(days=1, hours=5)),
            "is_all_day": False,
            "event_timezone": "America/New_York",
            "location": "WEH 5421",
            "org_id": world["org1"],
            "category_id": world["cat1"],
            "source_url": "https://example.test",
            "description": "Bring questions",
            "user_is_admin": True,
        },
        updated_tags=[{"name": "exam"}],
        updated_recurrence={},
        updated_child={},
        update_scope="all",
    )

    assert resp.status_code == 200, resp.get_json()
    assert shown(event_id) == [("03-02 13:00", 120, "Review session", "WEH 5421")]
    occurrence = db.query(EventOccurrence).filter_by(event_id=event_id).one()
    assert occurrence.description == "Bring questions"
    assert occurrence.source_url == "https://example.test"
    assert occurrence.recurrence.name == "ONETIME"
    assert db.query(UserSavedEvent).filter_by(event_id=event_id).count() == 1


def test_all_day(db, make_event, patch):
    event_id = make_event(rule={"count": 3})
    midnight = START.replace(hour=0)

    resp = patch(
        event_id,
        {
            "is_all_day": True,
            "start_datetime": _iso(midnight),
            "end_datetime": _iso(midnight + timedelta(days=1)),
        },
    )

    assert resp.status_code == 200, resp.get_json()
    rows = db.query(EventOccurrence).filter_by(event_id=event_id).all()
    assert [r.is_all_day for r in rows] == [True] * 3
    # The third Monday is after the clock change and still starts at midnight.
    assert {r.start_datetime.astimezone(NY).hour for r in rows} == {0}


def test_recurring_time_change_keeps_exceptions(db, make_event, patch, shown):
    # UNTIL is exactly the last start, as Google writes it.
    event_id = make_event(rule={"until": START + timedelta(weeks=5)})
    rule_id = _rule_id(db, event_id)
    db.add(RecurrenceExdate(rrule_id=rule_id, exdate=START + timedelta(weeks=1)))
    # An imported override repeats the fields it does not change.
    db.add(
        EventOverride(
            rrule_id=rule_id,
            recurrence_date=START + timedelta(weeks=2),
            new_start=START + timedelta(weeks=2),
            new_end=START + timedelta(weeks=2, hours=1),
            new_title="Office hours",
            new_location="Zoom",
        )
    )
    db.add(
        EventOverride(
            rrule_id=rule_id,
            recurrence_date=START + timedelta(weeks=3),
            new_start=START + timedelta(weeks=3, days=1, hours=6),
            new_end=START + timedelta(weeks=3, days=1, hours=8),
            new_title="Guest lecture",
            new_location="GHC 4401",
        )
    )
    # Same start, but 90 minutes long.
    db.add(
        EventOverride(
            rrule_id=rule_id,
            recurrence_date=START + timedelta(weeks=4),
            new_start=START + timedelta(weeks=4),
            new_end=START + timedelta(weeks=4, minutes=90),
        )
    )
    db.commit()

    resp = patch(
        event_id,
        {
            "title": "OH",
            "location": "GHC 5000",
            "start_datetime": _iso(START + timedelta(hours=1)),
            "end_datetime": _iso(START + timedelta(hours=3)),
        },
        updated_recurrence={},
    )

    assert resp.status_code == 200, resp.get_json()
    assert shown(event_id) == [
        ("03-01 11:00", 120, "OH", "GHC 5000"),
        ("03-15 11:00", 120, "OH", "Zoom"),
        ("03-23 16:00", 120, "Guest lecture", "GHC 5000"),
        ("03-29 11:00", 90, "OH", "GHC 5000"),
        ("04-05 11:00", 120, "OH", "GHC 5000"),
    ]


@pytest.mark.parametrize(
    "rule, start, days, expected",
    [
        # Off the pattern: Mondays become Tuesdays, and the cancelled week stays cancelled.
        ({"by_day": ["MO"]}, START, 1, ["03-02", "03-16", "03-23"]),
        ({"by_day": ["MO"]}, START, -1, ["02-28", "03-14", "03-21"]),
        ({"by_day": None}, START, 1, ["03-02", "03-16", "03-23"]),
        # Still on the pattern: the series starts later, March 8 stays cancelled.
        ({"by_day": ["MO", "WE"]}, START, 2, ["03-03", "03-10", "03-15"]),
        # A start that was never a class day does not define the pattern.
        ({"by_day": ["MO"]}, START - timedelta(days=4), 1, ["03-01", "03-15"]),
        (
            {"frequency": "MONTHLY", "by_day": ["1MO"]},
            START,
            8,
            ["03-09", "04-13", "05-11"],
        ),
        (
            {"frequency": "MONTHLY", "by_day": None, "by_month_day": 1},
            START,
            2,
            ["03-03", "04-03", "05-03"],
        ),
    ],
)
def test_recurring_date_change(
    db, make_event, patch, shown, rule, start, days, expected
):
    event_id = make_event(
        rule={"count": 4, **rule},
        start_datetime=start,
        end_datetime=start + timedelta(hours=1),
    )
    db.add(
        RecurrenceExdate(
            rrule_id=_rule_id(db, event_id), exdate=START + timedelta(weeks=1)
        )
    )
    db.commit()

    new_start = start + timedelta(days=days)
    resp = patch(
        event_id,
        {
            "start_datetime": _iso(new_start),
            "end_datetime": _iso(new_start + timedelta(hours=1)),
        },
    )

    assert resp.status_code == 200, resp.get_json()
    dates = _dates(shown(event_id))
    assert dates[: len(expected)] == [f"{d} 10:00" for d in expected]


def test_imported_event(world, db, patch, shown):
    ics = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Google Inc//Google Calendar 70.9054//EN
X-WR-TIMEZONE:America/New_York
BEGIN:VEVENT
UID:oh@google.com
DTSTART;TZID=America/New_York:20270301T100000
DTEND;TZID=America/New_York:20270301T110000
RRULE:FREQ=WEEKLY;UNTIL=20270329T140000Z;BYDAY=MO
EXDATE;TZID=America/New_York:20270308T100000
SUMMARY:Office hours
LOCATION:GHC 4401
END:VEVENT
BEGIN:VEVENT
UID:oh@google.com
RECURRENCE-ID;TZID=America/New_York:20270315T100000
DTSTART;TZID=America/New_York:20270315T100000
DTEND;TZID=America/New_York:20270315T110000
SUMMARY:Office hours
LOCATION:Zoom
END:VEVENT
END:VCALENDAR
"""
    result = import_ical_feed_using_helpers(
        db_session=db,
        ical_text_or_url=ics,
        calendar_source_id=world["cs1"],
        org_id=world["org1"],
        category_id=world["cat1"],
        user_id=world["bob"],
        source_url="https://x.test/a.ics",
    )
    db.commit()
    [event_id] = result["event_ids"]
    assert _dates(shown(event_id)) == [
        f"03-{d} 10:00" for d in ("01", "15", "22", "29")
    ]

    resp = patch(
        event_id,
        {
            "title": "OH",
            "location": "GHC 5000",
            "start_datetime": _iso(START.replace(hour=14)),
            "end_datetime": _iso(START.replace(hour=15)),
        },
        updated_recurrence={},
    )

    assert resp.status_code == 200, resp.get_json()
    assert shown(event_id) == [
        ("03-01 14:00", 60, "OH", "GHC 5000"),
        ("03-15 14:00", 60, "OH", "Zoom"),
        ("03-22 14:00", 60, "OH", "GHC 5000"),
        ("03-29 14:00", 60, "OH", "GHC 5000"),
    ]


def test_updated_recurrence(db, make_event, patch, shown):
    event_id = make_event(rule={"count": 4})
    db.add(
        RecurrenceExdate(
            rrule_id=_rule_id(db, event_id), exdate=START + timedelta(weeks=1)
        )
    )
    db.commit()
    recurrence = {
        "frequency": "WEEKLY",
        "interval": 1,
        "count": 5,
        "until": None,
        "event_id": -1,
        "by_day": ["MO", "FR"],
        "by_month": None,
        "by_month_day": None,
        "start_datetime": _iso(START),
    }

    resp = patch(event_id, {"title": "OH"}, updated_recurrence=recurrence)

    assert resp.status_code == 200, resp.get_json()
    assert _dates(shown(event_id)) == [
        "03-01 10:00",
        "03-05 10:00",
        "03-12 10:00",
        "03-15 10:00",
    ]

    one_time = make_event(title="Review")
    resp = patch(one_time, {"title": "Final review"}, updated_recurrence=recurrence)
    assert resp.status_code == 200, resp.get_json()
    assert len(shown(one_time)) == 5


def test_timezone_change(make_event, patch, shown):
    event_id = make_event(rule={"count": 3})
    la = ZoneInfo("America/Los_Angeles")
    start = START.replace(tzinfo=la)

    resp = patch(
        event_id,
        {
            "event_timezone": "America/Los_Angeles",
            "start_datetime": _iso(start),
            "end_datetime": _iso(start + timedelta(hours=1)),
        },
    )

    assert resp.status_code == 200, resp.get_json()
    assert _dates(shown(event_id, la)) == ["03-01 10:00", "03-08 10:00", "03-15 10:00"]


@pytest.mark.parametrize(
    "body, message",
    [
        ({"updated_event": {"start_datetime": "tomorrow"}}, "start_datetime"),
        ({"updated_event": {"event_timezone": "Mars/Olympus"}}, "event_timezone"),
        ({"updated_event": {"title": None}}, "title"),
        (
            {"updated_event": {"end_datetime": _iso(START - timedelta(hours=1))}},
            "end_datetime",
        ),
        (
            {
                "updated_event": {"title": "x"},
                "updated_recurrence": {"frequency": "HOURLY"},
            },
            "frequency",
        ),
        (
            {
                "updated_event": {"title": "x"},
                "updated_recurrence": {
                    "frequency": "WEEKLY",
                    "until": _iso(START - timedelta(days=30)),
                },
            },
            "no dates",
        ),
    ],
)
def test_rejected_edit_changes_nothing(
    client, bearer, make_event, shown, body, message
):
    event_id = make_event(rule={"count": 2})
    before = shown(event_id)

    resp = client.patch(f"/api/events/{event_id}", json=body, headers=bearer(**BOB))

    assert resp.status_code == 400
    assert message in resp.get_json()["error"]
    assert shown(event_id) == before


@pytest.fixture
def create(client, world, bearer):
    def _create(start, end, **fields):
        return client.post(
            "/api/events/create_event",
            json={
                "org_id": world["org1"],
                "category_id": world["cat1"],
                "title": "Movie night",
                "location": "McConomy",
                "start_datetime": _iso(start),
                "end_datetime": _iso(end),
                "event_timezone": "America/New_York",
                "recurrence": "ONETIME",
                **fields,
            },
            headers=bearer(**BOB),
        )

    return _create


def _weekly(start, **rule):
    return {
        "recurrence": "RECURRING",
        "recurrence_data": {
            "frequency": "WEEKLY",
            "interval": 1,
            "by_day": ["MO"],
            "start_datetime": _iso(start),
            **rule,
        },
    }


def test_create_past_midnight(create, shown):
    late = START.replace(hour=22)

    resp = create(late, late + timedelta(hours=4))

    assert resp.status_code == 201, resp.get_json()
    assert shown(resp.get_json()["event_id"]) == [
        ("03-01 22:00", 240, "Movie night", "McConomy")
    ]


def test_create_refuses_an_end_before_the_start(create, db):
    before = db.query(Event).count()

    resp = create(START, START - timedelta(hours=1))

    assert resp.status_code == 400
    assert "before" in resp.get_json()["error"]
    assert db.query(Event).count() == before


def test_create_refuses_a_series_without_dates(create, db):
    before = db.query(Event).count()

    resp = create(
        START,
        START + timedelta(hours=1),
        **_weekly(START, until=_iso(START - timedelta(days=1))),
    )

    assert resp.status_code == 400
    assert db.query(Event).count() == before


def test_the_host_decides_the_event_type(create, db, world):
    event_id = create(START, START + timedelta(hours=1)).get_json()["event_id"]
    assert db.get(Event, event_id).event_type == "CLUB"

    db.get(Organization, world["org1"]).type = "COURSE"
    db.commit()
    event_id = create(START, START + timedelta(hours=2)).get_json()["event_id"]
    assert db.get(Event, event_id).event_type == "ACADEMIC"


def test_change_how_an_event_repeats(client, create, patch, shown):
    end = START + timedelta(hours=1)
    until = _iso(START + timedelta(weeks=2, hours=5))
    event_id = create(START, end, **_weekly(START, until=until)).get_json()["event_id"]
    assert _dates(shown(event_id)) == ["03-01 10:00", "03-08 10:00", "03-15 10:00"]

    rule = client.get(f"/api/events/{event_id}").get_json()["recurrence_rule"]
    assert (rule["frequency"], rule["interval"]) == ("WEEKLY", 1)
    assert rule["by_day"] == ["MO"]
    assert datetime.fromisoformat(rule["until"]) == START + timedelta(weeks=2, hours=5)

    patch(event_id, {"title": "x"}, updated_recurrence={**rule, "interval": 2})
    assert _dates(shown(event_id)) == ["03-01 10:00", "03-15 10:00"]

    resp = patch(event_id, {"title": "x"}, updated_recurrence=None)
    assert resp.status_code == 200, resp.get_json()
    assert _dates(shown(event_id)) == ["03-01 10:00"]
    event = client.get(f"/api/events/{event_id}").get_json()
    assert event["recurrence_rule"] is None


def test_an_edit_is_marked_for_the_imports(db, make_event, patch):
    event_id = make_event()
    for title in ("Review session", "Midterm review"):
        patch(event_id, {"title": title})

    assert len(db.get(Event, event_id, populate_existing=True).user_edited) == 1
