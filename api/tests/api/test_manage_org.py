"""What the manager page relies on. Against Postgres, for its cascades and array columns."""

import pytest
import requests
from sqlalchemy.orm import sessionmaker

from app.api.events import _import_ical_background
from app.models.models import Admin, CalendarSource, Event
from tests.api.conftest import BOB

ICS = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Test//EN
{events}
END:VCALENDAR
"""
VEVENT = """BEGIN:VEVENT
UID:{uid}
DTSTART:20270114T230000Z
DTEND:20270115T000000Z
SUMMARY:{uid}
END:VEVENT"""


@pytest.fixture
def session_factory(engine):
    connection = engine.connect()
    transaction = connection.begin()
    yield sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
    transaction.rollback()
    connection.close()


def _update(client, world, bearer, user, **change):
    body = {"user_id": world[user], "org_id": world["org1"], **change}
    return client.patch(
        "/api/organizations/update_admin", json=body, headers=bearer(**BOB)
    )


def _remove(client, world, bearer, user):
    body = {"user_id": world[user], "org_id": world["org1"]}
    return client.delete(
        "/api/organizations/delete_admin", json=body, headers=bearer(**BOB)
    )


def _access(db, world, user):
    admin = db.query(Admin).filter_by(user_id=world[user], org_id=world["org1"]).one()
    return admin.role, admin.category_id


def test_the_last_admin_cannot_leave_or_lose_the_role(client, world, bearer, db):
    # Carol is an admin too, but only of one category.
    assert _remove(client, world, bearer, "bob").status_code == 409
    assert _update(client, world, bearer, "bob", role="manager").status_code == 409
    narrowed = _update(client, world, bearer, "bob", category_id=world["cat1"])
    assert narrowed.status_code == 409
    assert _access(db, world, "bob") == ("admin", None)


def test_an_admin_can_leave_once_someone_else_has_the_whole_org(
    client, world, bearer, db
):
    widened = _update(client, world, bearer, "carol", role="admin", category_id=None)
    assert widened.status_code == 200
    assert _access(db, world, "carol") == ("admin", None)

    assert _remove(client, world, bearer, "bob").status_code == 200


def test_changing_only_the_role_keeps_the_category(client, world, bearer, db):
    assert _update(client, world, bearer, "carol", role="manager").status_code == 200
    assert _access(db, world, "carol") == ("manager", world["cat1"])


def test_access_cannot_be_limited_to_another_orgs_category(client, world, bearer, db):
    resp = _update(client, world, bearer, "carol", category_id=world["cat2"])
    assert resp.status_code == 400
    assert _access(db, world, "carol") == ("admin", world["cat1"])


def _source(client, world, bearer):
    resp = client.get(
        f"/api/organizations/{world['org1']}/calendar_sources", headers=bearer(**BOB)
    )
    [source] = resp.get_json()["calendar_sources"]
    return source


@pytest.fixture
def sync(world, session_factory, monkeypatch):
    """Runs the import a linked calendar starts, with this answer from its address."""

    def run(status, body=""):
        response = requests.Response()
        response.status_code = status
        response._content = body.encode()
        monkeypatch.setattr("app.services.ical.requests.get", lambda *a, **k: response)
        monkeypatch.setattr("app.api.events.get_session", session_factory)
        _import_ical_background(
            world["cs1"],
            "https://example.com/a.ics",
            world["org1"],
            world["cat1"],
            None,
            "CLUB",
            world["bob"],
        )

    return run


def test_a_link_reports_its_events_and_why_it_failed(client, world, bearer, sync):
    sync(200, ICS.format(events=VEVENT.format(uid="gbm")))
    source = _source(client, world, bearer)
    assert (source["last_sync_status"], source["event_count"]) == ("ok", 1)
    assert source["last_fetched_at"]

    sync(404)
    source = _source(client, world, bearer)
    assert source["last_sync_status"] == "error"
    assert source["last_error"]

    sync(200, ICS.format(events=VEVENT.format(uid="gbm")))
    assert _source(client, world, bearer)["last_error"] is None


def test_an_event_deleted_from_a_calendar_goes_away_at_the_next_sync(
    world, db, event_factory, sync
):
    both = "\n".join(VEVENT.format(uid=uid) for uid in ("gbm", "social"))
    sync(200, ICS.format(events=both))
    # The same event, linked by another club.
    other = db.get(CalendarSource, world["cs2"])
    db.add(
        event_factory(title="social", ical_uid="social", calendar_source_id=other.id)
    )
    db.commit()

    sync(200, ICS.format(events=VEVENT.format(uid="gbm")))

    left = db.query(Event.calendar_source_id, Event.ical_uid).filter(
        Event.calendar_source_id.isnot(None)
    )
    assert sorted(left) == [(world["cs1"], "gbm"), (world["cs2"], "social")]


def test_removing_a_category_removes_its_events_links_and_people(
    client, world, bearer, db
):
    path = f"/api/organizations/{world['org1']}/categories/{world['cat1']}"
    assert client.delete(path, headers=bearer(**BOB)).status_code == 200

    assert [e.id for e in db.query(Event).filter_by(org_id=world["org1"])] == [
        world["ev1b"]
    ]
    assert db.query(CalendarSource).filter_by(org_id=world["org1"]).count() == 0
    assert [a.user_id for a in db.query(Admin).filter_by(org_id=world["org1"])] == [
        world["bob"]
    ]


def test_deleting_an_org_removes_everything_in_it(client, world, bearer, db):
    path = f"/api/organizations/{world['org1']}"
    assert client.delete(path, headers=bearer(**BOB)).status_code == 204

    for model in (Event, CalendarSource, Admin):
        assert db.query(model).filter_by(org_id=world["org1"]).count() == 0
