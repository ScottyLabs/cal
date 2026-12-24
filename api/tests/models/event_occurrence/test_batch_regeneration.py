from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.models.enums import FrequencyType
from app.models.event_occurrence import build_occurrences
from app.models.models import (
    EventOccurrence,
    EventOverride,
    RecurrenceExdate,
    RecurrenceRdate,
)

NY = ZoneInfo("America/New_York")


def _snapshot(db, event_ids):
    # event_saved_at is left out: it records the event's last_updated_at, which every regeneration bumps, so it differs between any two runs.
    return sorted(
        (
            o.event_id,
            o.start_datetime,
            o.end_datetime,
            o.title,
            o.description,
            o.location,
            o.org_id,
            o.category_id,
            o.is_all_day,
            o.source_url,
            str(o.recurrence),
        )
        for o in db.query(EventOccurrence)
        .filter(EventOccurrence.event_id.in_(event_ids))
        .all()
    )


def _make_events(db, event_factory, recurrence_rule_factory):
    """Three weekly events across the Nov 1 DST change: plain, EXDATE, RDATE+override."""
    start = datetime(2026, 9, 28, 9, 30, tzinfo=NY)
    events = []
    for i in range(3):
        s = start + timedelta(days=i)
        event = event_factory(
            start_datetime=s.astimezone(timezone.utc),
            end_datetime=(s + timedelta(minutes=80)).astimezone(timezone.utc),
            event_timezone="America/New_York",
            location=f"Room {i}",
            semester="Fall_26",
            title=f"Batch Test {i}",
        )
        rule = recurrence_rule_factory(
            event_id=event.id,
            frequency=FrequencyType.WEEKLY,
            interval=1,
            start_datetime=event.start_datetime,
            count=10,
        )
        events.append((event, rule, s))

    _, rule, s = events[1]
    db.add(RecurrenceExdate(rrule_id=rule.id, exdate=s + timedelta(weeks=2)))

    _, rule, s = events[2]
    db.add(RecurrenceRdate(rrule_id=rule.id, rdate=s + timedelta(days=3)))
    db.add(
        EventOverride(
            rrule_id=rule.id,
            recurrence_date=s + timedelta(weeks=4),
            new_start=s + timedelta(weeks=4, hours=2),
            new_end=s + timedelta(weeks=4, hours=3),
            new_title="Moved",
            new_location="Elsewhere",
        )
    )
    db.flush()
    return events


def test_dates_left_out_added_and_changed(db, event_factory, recurrence_rule_factory):
    events = _make_events(db, event_factory, recurrence_rule_factory)
    ids = [event.id for event, _, _ in events]

    build_occurrences(db, [*ids, max(ids) + 1000])

    rows = _snapshot(db, ids)
    assert [sum(row[0] == id for row in rows) for id in ids] == [10, 9, 11]
    assert [row[5] for row in rows if row[3] == "Moved"] == ["Elsewhere"]

    build_occurrences(db, ids)
    assert _snapshot(db, ids) == rows


def test_an_event_without_a_rule_has_one_date(db, event_factory):
    event = event_factory(
        source_url="https://tartanconnect.cmu.edu/rsvp_boot?id=1",
        description="Free Food",
    )

    # Reruns replace the occurrence instead of adding another.
    for _ in range(2):
        build_occurrences(db, [event.id])

    rows = _snapshot(db, [event.id])
    assert rows == [
        (
            event.id,
            event.start_datetime,
            event.end_datetime,
            event.title,
            "Free Food",
            event.location,
            event.org_id,
            event.category_id,
            False,
            "https://tartanconnect.cmu.edu/rsvp_boot?id=1",
            "RecurrenceType.ONETIME",
        )
    ]
