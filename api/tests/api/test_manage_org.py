"""What managing a page relies on."""

from urllib.parse import urlsplit

import pytest

from app.models.models import Admin, CalendarSource, Event, Logo, Organization
from app.services.calendar_sync import (
    claim_due_calendar,
    import_calendar,
    next_sync,
    sync_due_calendars,
)
from app.services.public_page import Page
from tests.api.conftest import BOB, CAROL
from tests.pictures import jpeg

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


def _person(world, user):
    return f"/api/organizations/{world['org1']}/people/{world[user]}"


def _update(client, world, bearer, user, **change):
    return client.patch(_person(world, user), json=change, headers=bearer(**BOB))


def _remove(client, world, bearer, user):
    return client.delete(_person(world, user), headers=bearer(**BOB))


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

    assert _remove(client, world, bearer, "bob").status_code == 204


def test_changing_only_the_role_keeps_the_category(client, world, bearer, db):
    assert _update(client, world, bearer, "carol", role="manager").status_code == 200
    assert _access(db, world, "carol") == ("manager", world["cat1"])


def test_access_cannot_be_limited_to_another_orgs_category(client, world, bearer, db):
    resp = _update(client, world, bearer, "carol", category_id=world["cat2"])
    assert resp.status_code == 400
    assert _access(db, world, "carol") == ("admin", world["cat1"])


def _sources(db, world):
    return db.query(CalendarSource).filter_by(org_id=world["org1"]).count()


def _source(client, world, bearer):
    resp = client.get(
        f"/api/organizations/{world['org1']}/calendars", headers=bearer(**BOB)
    )
    [source] = resp.get_json()
    return source


@pytest.fixture
def sync(world, session_factory, monkeypatch):
    """Runs the import a linked calendar starts, with this answer from its address."""

    def run(status, body="", run_sync=lambda: import_calendar(world["cs1"])):
        page = Page("https://club.test/a.ics", status, "text/calendar", body)
        monkeypatch.setattr("app.services.ical.get_public", lambda url: page)
        monkeypatch.setattr("app.services.calendar_sync.get_session", session_factory)
        run_sync()

    return run


def test_a_link_reports_its_events_and_why_it_failed(client, world, bearer, sync):
    sync(200, ICS.format(events=VEVENT.format(uid="gbm")))
    source = _source(client, world, bearer)
    assert (source["last_sync_status"], source["event_count"]) == ("ok", 1)
    assert source["last_fetched_at"]

    sync(404)
    source = _source(client, world, bearer)
    # What was there stays.
    assert (source["last_sync_status"], source["event_count"]) == ("error", 1)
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


def test_calendars_sync_by_themselves_when_due(world, db, sync):
    ours, later = (
        db.get(CalendarSource, world["cs1"]),
        db.get(CalendarSource, world["cs2"]),
    )
    later.next_due_at = next_sync(later)
    db.commit()

    sync(200, ICS.format(events=VEVENT.format(uid="gbm")), sync_due_calendars)

    db.expire_all()
    assert ours.last_sync_status == "ok"
    assert [e.ical_uid for e in ours.events] == ["gbm"]
    assert later.last_sync_status is None
    # Its next turn is hours away, so nothing is due now.
    assert claim_due_calendar() is None


def test_one_broken_calendar_does_not_stop_the_others(world, db, sync, monkeypatch):
    tried = []

    def fail(db, source, feed):
        tried.append(source.id)
        raise RuntimeError("broken")

    monkeypatch.setattr("app.services.ical.save", fail)
    sync(200, ICS.format(events=""), sync_due_calendars)

    assert sorted(tried) == [world["cs1"], world["cs2"]]


def test_unlinking_a_calendar_removes_its_events(client, world, bearer, db, sync):
    before = db.query(Event).count()
    sync(200, ICS.format(events=VEVENT.format(uid="gbm")))
    assert db.query(Event).count() == before + 1

    path = f"/api/organizations/{world['org1']}/calendars/{world['cs1']}"
    assert client.delete(path, headers=bearer(**BOB)).status_code == 204

    assert db.query(Event).count() == before
    assert _sources(db, world) == 0


def test_deleting_an_org_removes_everything_in_it(client, world, bearer, db):
    path = f"/api/organizations/{world['org1']}"
    assert client.delete(path, headers=bearer(**BOB)).status_code == 204

    for model in (Event, CalendarSource, Admin):
        assert db.query(model).filter_by(org_id=world["org1"]).count() == 0


def test_a_club_says_what_it_is(client, world, bearer):
    def save(user, **about):
        path = f"/api/organizations/{world['org1']}"
        return client.patch(path, json=about, headers=bearer(**user)).status_code

    about = {"description": " We fold paper. ", "website": "https://origami.test"}
    assert save(CAROL, **about) == 403
    assert save(BOB, **about) == 204
    summary = client.get(f"/api/organizations/{world['org1']}/summary").get_json()
    assert summary["description"] == "We fold paper."
    assert summary["website"] == "https://origami.test"
    assert save(BOB, website="javascript:alert(1)") == 400
    assert save(BOB, description="x" * 2001) == 400
    assert save(BOB) == 204


def test_only_a_club_that_was_added_here_has_a_name_of_its_own(
    client, world, bearer, db
):
    org = db.get(Organization, world["org1"])

    def save(**about):
        path = f"/api/organizations/{org.id}"
        return client.patch(path, json=about, headers=bearer(**BOB)).status_code

    org.description = "We fold."
    db.commit()
    own = {"name": "Origami Club", "tags": ["Social"], "join_url": "https://join.test"}
    assert save(**own) == 204
    db.expire_all()
    assert (org.name, org.tags, org.join_url) == tuple(own.values())
    # What is not in it stays.
    assert org.description == "We fold."
    assert save(name=" ") == save(join_url="javascript:x") == save(tags="Social") == 400
    assert save(name="ORG two") == 409
    org.join_url = "https://tartanconnect.cmu.edu/club_signup?club_id=1"
    db.commit()
    assert save(name="Folders") == 400
    assert save(website="https://origami.test") == 204


def test_a_club_uploads_its_logo(client, world, bearer, db):
    path = f"/api/organizations/{world['org1']}"
    logo = jpeg()

    def upload(user, body=logo):
        return client.put(f"{path}/logo", data=body, headers=bearer(**user))

    assert upload(CAROL).status_code == 403
    assert upload(BOB, b"<svg onload=alert(1)>").status_code == 400
    first = upload(BOB).get_json()["logo"]
    second = upload(BOB).get_json()["logo"]
    assert client.get(f"{path}/summary").get_json()["logo"] == second
    assert client.get(urlsplit(second).path).data == logo
    assert client.get(urlsplit(first).path).status_code == 404

    # A copy from TartanConnect can be another kind of picture.
    db.query(Logo).update({"jpeg": b"\x89PNG\r\n"})
    db.commit()
    assert client.get(urlsplit(second).path).mimetype == "image/png"
