from app.models.models import Event


def test_events_by_org(client, world, db):
    event = db.get(Event, world["ev1"])
    event.calendar_source_id = world["cs1"]
    db.commit()

    resp = client.get(f"/api/events/by_org/{world['org1']}")
    assert resp.status_code == 200
    [row] = resp.get_json()["events"]
    assert row["title"] == "One"
    assert row["all_day"] is False
    assert row["updated_at"]

    resp = client.get(f"/api/events/by_org/{world['org2']}")
    assert (resp.status_code, resp.get_json()) == (200, {"events": []})
