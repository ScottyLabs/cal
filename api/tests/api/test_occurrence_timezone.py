from datetime import datetime, timezone

from app.models.models import Event, EventOccurrence


def test_org_occurrences_carry_the_event_timezone(client, world, db):
    event = db.get(Event, world["ev1"])
    event.event_timezone = "Asia/Qatar"
    db.add(
        EventOccurrence(
            id=1,
            event_id=event.id,
            org_id=event.org_id,
            category_id=event.category_id,
            title=event.title,
            location="",
            is_all_day=False,
            recurrence="ONETIME",
            start_datetime=datetime(2027, 1, 12, 5, 30, tzinfo=timezone.utc),
            end_datetime=datetime(2027, 1, 12, 6, 45, tzinfo=timezone.utc),
            event_saved_at=datetime(2027, 1, 1, tzinfo=timezone.utc),
        )
    )
    db.commit()

    org = client.get(f"/api/organizations/org/{world['org1']}").get_json()

    [occurrence] = org["events"]["General"]
    assert occurrence["event_timezone"] == "Asia/Qatar"
