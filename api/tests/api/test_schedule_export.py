from datetime import date, datetime, timezone

import pytest
from icalendar import Calendar

from app.models.models import EventOccurrence, Schedule, ScheduleOrg

from .conftest import ALICE, BOB


@pytest.fixture
def schedule_id(db, world):
    schedule = Schedule(user_id=world["alice"], name="Fall")
    db.add(schedule)
    db.flush()
    db.add(ScheduleOrg(schedule_id=schedule.id, org_id=world["org1"]))

    def occurrence(title, start, end, **kwargs):
        db.add(
            EventOccurrence(
                event_id=world["ev1"],
                org_id=world["org1"],
                category_id=world["cat1"],
                title=title,
                start_datetime=start,
                end_datetime=end,
                event_saved_at=start,
                recurrence="ONETIME",
                **kwargs,
            )
        )

    occurrence(
        "Meeting",
        datetime(2026, 11, 5, 22, tzinfo=timezone.utc),
        datetime(2026, 11, 5, 23, tzinfo=timezone.utc),
        location="GHC 4401",
        is_all_day=False,
    )
    # Midnight to midnight in Pittsburgh, two days long.
    occurrence(
        "Hackathon",
        datetime(2026, 11, 7, 5, tzinfo=timezone.utc),
        datetime(2026, 11, 9, 5, tzinfo=timezone.utc),
        location="Rangos",
        is_all_day=True,
    )
    db.commit()
    return schedule.id


def test_export_has_every_occurrence(client, bearer, schedule_id):
    response = client.get(
        f"/api/schedule/export?schedule_id={schedule_id}", headers=bearer(**ALICE)
    )

    assert response.status_code == 200
    assert response.mimetype == "text/calendar"
    events = {
        str(e["summary"]): e for e in Calendar.from_ical(response.data).walk("VEVENT")
    }
    assert set(events) == {"Meeting", "Hackathon"}
    # SQLite drops the timezone, so compare the UTC clock time.
    start = events["Meeting"]["dtstart"].dt
    assert start.replace(tzinfo=None) == datetime(2026, 11, 5, 22)
    assert events["Meeting"]["location"] == "GHC 4401"
    assert events["Hackathon"]["dtstart"].dt == date(2026, 11, 7)
    assert events["Hackathon"]["dtend"].dt == date(2026, 11, 9)


def test_export_hides_other_users_schedules(client, bearer, schedule_id):
    response = client.get(
        f"/api/schedule/export?schedule_id={schedule_id}", headers=bearer(**BOB)
    )
    assert response.status_code == 404
