"""Connecting and disconnecting against a fake Google, and the events we send. What a sync does is in schedule/test_google.py."""

from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import pytest

from app.models.enums import FrequencyType
from app.models.models import (
    Event,
    EventOverride,
    Organization,
    RecurrenceExdate,
    RecurrenceRule,
    User,
)
from app.services.google_service import google_event_body
from tests.api.conftest import ALICE, BOB
from tests.api.google_fake import SITE


def _consent(client):
    """Go to Google and come back, as the browser does."""
    away = client.get(f"/api/google/authorize?redirect={SITE}/?justConnected=true")
    state = parse_qs(urlsplit(away.location).query)["state"][0]
    return client.get(f"/api/google/oauth/callback?code=c&state={state}")


def _connect(client, headers):
    assert _consent(client).location == f"{SITE}/?justConnected=true"
    # The connection belongs to the first person to use it.
    assert _authorized(client, headers)


def _authorized(client, headers):
    status = client.get("/api/google/calendar/status", headers=headers)
    return status.get_json()["authorized"]


def _expire_token(client):
    with client.session_transaction() as session:
        session["credentials"] = {
            **session["credentials"],
            "expiry": "2020-01-01T00:00:00Z",
        }


def test_connect_and_disconnect(client, world, bearer, google):
    headers = bearer(**ALICE)
    assert not _authorized(client, headers)

    _connect(client, headers)

    out = client.delete("/api/google/unauthorize", headers=headers)
    assert out.status_code == 200
    assert not google.grant_alive
    assert not _authorized(client, headers)


def test_our_calendar_is_not_one_of_the_others(client, world, bearer, google, db):
    headers = bearer(**ALICE)
    _connect(client, headers)
    google.calendars = {"ours": {}, "work": {}}
    db.get(User, world["alice"]).calendar_id = "ours"
    db.commit()

    calendars = client.get("/api/google/calendars", headers=headers).get_json()

    assert [calendar["id"] for calendar in calendars] == ["primary", "work"]


def test_expired_token_is_refreshed_once(client, world, bearer, google):
    headers = bearer(**ALICE)
    _connect(client, headers)
    _expire_token(client)
    google.requests.clear()

    assert _authorized(client, headers)
    assert _authorized(client, headers)
    assert google.requests == ["https://oauth2.googleapis.com/token"]


def test_revoked_access_shows_as_disconnected(client, world, bearer, google):
    headers = bearer(**ALICE)
    _connect(client, headers)
    _expire_token(client)
    google.grant_alive = False

    assert not _authorized(client, headers)
    resp = client.get("/api/google/calendars", headers=headers)
    assert resp.status_code == 401
    # The website only sends the user to Google when this header is absent.
    assert "WWW-Authenticate" not in resp.headers


def test_a_connection_that_ended_by_itself_is_reported_until_it_is_settled(
    client, world, bearer, google
):
    headers = bearer(**ALICE)

    def status(who=headers):
        found = client.get("/api/google/calendar/status", headers=who).get_json()
        return {name: found[name] for name in ("authorized", "expired")}

    assert status() == {"authorized": False, "expired": False}
    _connect(client, headers)
    _expire_token(client)
    google.grant_alive = False

    assert status() == {"authorized": False, "expired": True}
    assert status() == {"authorized": False, "expired": True}
    assert status(bearer(**BOB))["expired"] is False

    google.grant_alive = True
    _connect(client, headers)
    assert status() == {"authorized": True, "expired": False}

    _expire_token(client)
    google.grant_alive = False
    assert status()["expired"] is True
    client.delete("/api/google/unauthorize", headers=headers)
    assert status() == {"authorized": False, "expired": False}


def test_next_person_on_the_browser_does_not_inherit_the_connection(
    client, world, bearer, google, db
):
    _connect(client, bearer(**ALICE))

    assert not _authorized(client, bearer(**BOB))
    resp = client.post("/api/google/sync", json={}, headers=bearer(**BOB))
    assert resp.status_code == 401
    assert db.get(User, world["bob"]).calendar_id is None


def test_cookie_survives_a_restart_and_holds_no_app_secret(client, world, google):
    cookie = _consent(client).headers["Set-Cookie"]

    assert "Expires=" in cookie
    assert "HttpOnly" in cookie and "SameSite=Lax" in cookie
    with client.session_transaction() as session:
        assert "client-secret" not in str(dict(session))


def test_people_choose_an_account_that_google_does_not_block(client):
    away = client.get("/api/google/authorize")
    asked = parse_qs(urlsplit(away.location).query)
    assert (asked["prompt"], asked["hd"]) == (["select_account consent"], ["*"])


@pytest.mark.parametrize(
    "query", ["code=x&state=y", "error=access_denied&state={state}"]
)
def test_unusable_callback_returns_to_the_site(client, world, bearer, google, query):
    away = client.get("/api/google/authorize")
    state = parse_qs(urlsplit(away.location).query)["state"][0]

    resp = client.get(f"/api/google/oauth/callback?{query.format(state=state)}")

    assert (resp.status_code, resp.location) == (302, SITE)
    assert not _authorized(client, bearer(**ALICE))


@pytest.mark.parametrize(
    ("granted", "is_enough"),
    [
        # Unticked, but allowed in an older version.
        ("openid https://www.googleapis.com/auth/userinfo.email", False),
        ("openid https://www.googleapis.com/auth/calendar", True),
    ],
)
def test_what_google_allows_can_be_less_or_more(
    client, world, bearer, google, granted, is_enough
):
    google.granted_scopes = granted

    assert _consent(client).status_code == 302
    assert _authorized(client, bearer(**ALICE)) == is_enough


def test_class_repeats_on_the_days_it_meets():
    """A TuTh section stored from Monday, the first day of term, as the SOC import does."""
    utc = timezone.utc
    monday = datetime(2027, 1, 11, 19, 0, tzinfo=utc)
    moved = datetime(2027, 2, 2, 19, 0, tzinfo=utc)
    event = Event(
        org=Organization(name="15-122 Principles", type="COURSE"),
        title="15122 1",
        location="DH 2210",
        event_timezone="America/New_York",
        is_all_day=False,
        start_datetime=monday,
        end_datetime=monday + timedelta(minutes=80),
        recurrence_rules=[
            RecurrenceRule(
                frequency=FrequencyType.WEEKLY,
                interval=1,
                start_datetime=monday,
                until=datetime(2027, 5, 6, 3, 59, 59, tzinfo=utc),
                by_day=["TU", "TH"],
                recurrence_exdates=[
                    RecurrenceExdate(exdate=datetime(2027, 3, 16, 18, 0, tzinfo=utc))
                ],
                event_overrides=[
                    EventOverride(
                        recurrence_date=moved, new_start=moved + timedelta(hours=2)
                    )
                ],
            )
        ],
    )

    body = google_event_body(event)

    assert body["start"] == {
        "dateTime": "2027-01-12T14:00:00-05:00",
        "timeZone": "America/New_York",
        "date": None,
    }
    assert body["end"]["dateTime"] == "2027-01-12T15:20:00-05:00"
    assert body["recurrence"] == [
        "RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=20270506T035959Z;BYDAY=TU,TH",
        "EXDATE;TZID=America/New_York:20270202T140000",
        "EXDATE;TZID=America/New_York:20270316T140000",
    ]


def test_all_day_event_has_dates_not_times():
    start = datetime(2027, 4, 1, 4, 0, tzinfo=timezone.utc)
    event = Event(
        org=Organization(id=1, name="Spring Carnival", type="CLUB"),
        title="Carnival",
        location="Midway",
        event_timezone="America/New_York",
        is_all_day=True,
        start_datetime=start,
        end_datetime=start + timedelta(days=2),
    )

    body = google_event_body(event)

    assert body["start"]["date"] == "2027-04-01"
    assert body["end"]["date"] == "2027-04-03"  # Google's end date is exclusive
    assert body["recurrence"] is None


def test_signing_out_takes_the_access_from_the_browser(client, world, bearer, google):
    headers = bearer(**ALICE)
    _connect(client, headers)
    assert client.delete("/api/google/session").status_code == 204
    assert client.get_cookie("session") is None
    assert not _authorized(client, headers)
    # It stays connected on their other devices.
    assert google.grant_alive


def test_the_calendars_that_are_shown_go_with_the_account(client, bearer, world):
    def shown(who):
        path = "/api/google/calendar/status"
        return client.get(path, headers=bearer(**who)).get_json()["shown"]

    path = "/api/google/calendars/shown"
    chosen = {"ids": ["work@group.calendar.google.com"]}
    assert client.put(path, json=chosen, headers=bearer(**ALICE)).status_code == 204
    assert (shown(ALICE), shown(BOB)) == (chosen["ids"], None)
    client.delete("/api/google/unauthorize", headers=bearer(**ALICE))
    assert shown(ALICE) is None
