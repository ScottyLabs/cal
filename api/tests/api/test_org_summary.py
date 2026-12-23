from datetime import datetime, timedelta, timezone

from app.models.models import CalendarSource, Event

NOW = datetime.now(timezone.utc)


def summary(client, org_id):
    response = client.get(f"/api/organizations/{org_id}/summary")
    assert response.status_code == 200
    return response.get_json()


def days_from_now(occurrences):
    return [
        round(
            (
                datetime.fromisoformat(o["start_datetime"]) - NOW.replace(tzinfo=None)
            ).days
        )
        for o in occurrences
    ]


def test_upcoming_events_are_in_order_and_leave_out_the_past(
    client, world, db, occurrence_factory
):
    for days in (9, -3, 2):
        occurrence_factory(world["ev1"], NOW + timedelta(days=days, hours=1))
    occurrence_factory(world["ev1"], NOW - timedelta(minutes=30))
    occurrence_factory(world["ev2"], NOW + timedelta(days=1))
    db.commit()

    org = summary(client, world["org1"])

    assert (org["name"], org["type"]) == ("Org One", "CLUB")
    # The one that started half an hour ago is still going on.
    assert days_from_now(org["upcoming"]) == [-1, 2, 9]
    assert org["upcoming"][0]["org"] == "Org One"
    assert org["past"] == []


def test_past_events_stand_in_when_nothing_is_scheduled(
    client, world, db, occurrence_factory
):
    for days in (-30, -400, -3):
        occurrence_factory(world["ev1"], NOW + timedelta(days=days, hours=1))
    db.commit()

    org = summary(client, world["org1"])

    assert org["upcoming"] == []
    assert days_from_now(org["past"]) == [-3, -30]


def test_events_of_a_switched_off_calendar_are_left_out(
    client, world, db, occurrence_factory
):
    db.get(Event, world["ev1"]).calendar_source_id = world["cs1"]
    db.get(CalendarSource, world["cs1"]).active = False
    occurrence_factory(world["ev1"], NOW + timedelta(days=1))
    db.commit()

    assert summary(client, world["org1"])["upcoming"] == []


def test_unknown_org(client, world):
    response = client.get("/api/organizations/999/summary")
    assert response.status_code == 404
