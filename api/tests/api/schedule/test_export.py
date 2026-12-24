from datetime import date, datetime, timedelta, timezone

import pytest
from icalendar import Calendar

from app.models.models import GoingDate, UserSavedEvent

from ..conftest import ALICE, BOB


@pytest.fixture
def export(client, bearer):
    return lambda schedule_id, who=ALICE: client.get(
        f"/api/schedule/export?schedule_id={schedule_id}", headers=bearer(**who)
    )


def test_export_has_the_dates_the_student_goes_to(
    db,
    alice,
    schedule,
    event_factory,
    recurrence_rule_factory,
    occurrence_factory,
    export,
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

    response = export(schedule())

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


def test_export_hides_other_users_schedules(schedule, export):
    assert export(schedule(), BOB).status_code == 404
