"""What people see before and after importing a calendar from its link."""

import pytest
import requests

from app.models.models import CalendarSource, Event
from tests.api.conftest import ALICE, BOB

LINK = "https://calendar.google.com/calendar/ical/x/public/basic.ics"
FEED = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Google Inc//Google Calendar 70.9054//EN
X-WR-CALNAME:Origami Club
X-WR-TIMEZONE:America/New_York
BEGIN:VEVENT
UID:gbm
DTSTART:20270115T230000Z
DTEND:20270116T000000Z
RRULE:FREQ=WEEKLY;COUNT=3
SUMMARY:GBM
END:VEVENT
BEGIN:VEVENT
UID:gbm
RECURRENCE-ID:20270122T230000Z
DTSTART:20270123T000000Z
DTEND:20270123T010000Z
SUMMARY:GBM
END:VEVENT
BEGIN:VEVENT
UID:fair
DTSTART;VALUE=DATE:20270201
DTEND;VALUE=DATE:20270202
SUMMARY:Paper fair
END:VEVENT
BEGIN:VEVENT
UID:old
DTSTART:20200115T230000Z
DTEND:20200116T000000Z
SUMMARY:Ancient history
END:VEVENT
END:VCALENDAR
"""


@pytest.fixture
def feed(monkeypatch):
    def _feed(body=FEED, status=200, content_type="text/calendar"):
        response = requests.Response()
        response.status_code = status
        response._content = body.encode()
        response.headers["Content-Type"] = content_type
        monkeypatch.setattr(requests, "get", lambda *a, **kw: response)

    return _feed


@pytest.fixture
def preview(client, world, bearer):
    def _preview(link=LINK, user=BOB):
        return client.post(
            "/api/events/preview_gcal_link",
            json={
                "gcal_link": link,
                "org_id": world["org1"],
                "category_id": world["cat1"],
            },
            headers=bearer(**user),
        )

    return _preview


def test_preview_counts_what_would_be_imported(feed, preview, db):
    feed()
    before = db.query(Event).count()

    resp = preview()

    assert resp.status_code == 200
    assert resp.get_json() == {
        "name": "Origami Club",
        "events": 2,
        "too_old": 1,
        "titles": ["Paper fair", "GBM"],
    }
    assert db.query(Event).count() == before


@pytest.mark.parametrize(
    "answer, says",
    [
        # What Google answers for a calendar that is not public.
        ({"status": 404, "content_type": "text/html"}, "private"),
        ({"body": "<html>", "content_type": "text/html"}, "web page"),
        ({"body": "hello"}, "not lead to a calendar"),
        ({"status": 503}, "Try again"),
    ],
)
def test_preview_says_why_a_link_does_not_work(feed, preview, answer, says):
    feed(**answer)

    resp = preview()

    assert resp.status_code == 400
    assert says in resp.get_json()["error"]


@pytest.mark.parametrize("path", ["http://127.0.0.1:8080/a.ics", "http://[::1]/a.ics"])
def test_a_link_cannot_reach_our_own_network(monkeypatch, preview, path):
    asked = []

    def get(url, **_):
        asked.append(url)
        response = requests.Response()
        response.status_code = 302
        response.headers["Location"] = path
        return response

    monkeypatch.setattr(requests, "get", get)

    assert preview(path).status_code == 400
    assert asked == []
    # Nor by way of a public address. This one is of example.com.
    assert preview("https://93.184.215.14/a.ics").status_code == 400
    assert asked == ["https://93.184.215.14/a.ics"]


def test_preview_needs_permission(feed, preview):
    feed()

    assert preview(user=ALICE).status_code == 403


def test_a_secret_address_is_never_stored(client, world, bearer, db):
    link = "https://calendar.google.com/calendar/ical/x/private-0a1b/basic.ics"
    before = db.query(CalendarSource).count()

    resp = client.post(
        "/api/events/read_gcal_link",
        json={
            "gcal_link": link,
            "org_id": world["org1"],
            "category_id": world["cat1"],
        },
        headers=bearer(**BOB),
    )

    assert resp.status_code == 400
    assert "secret" in resp.get_json()["error"]
    assert db.query(CalendarSource).count() == before


def test_import_result(client, world, bearer, db, event_factory):
    source = db.get(CalendarSource, world["cs1"])
    source.last_sync_status = "ok"
    event_factory(calendar_source_id=source.id, user_edited=None)
    db.commit()

    def get(user):
        return client.get(f"/api/events/imports/{world['cs1']}", headers=bearer(**user))

    assert get(BOB).get_json() == {"status": "ok", "events": 1}
    assert get(ALICE).status_code == 403
