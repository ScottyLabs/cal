# # handles API logic (Google Calendar)
import json
import logging
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import requests
from flask import current_app, session
from google.auth.exceptions import RefreshError
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from app.models.recurrence_rule import get_rrule_from_db_rule
from app.utils.auth import current_user

log = logging.getLogger(__name__)

SCOPES = [
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/calendar",
    "openid",
    "https://www.googleapis.com/auth/calendar.readonly",
]


# Google's answers for something the user already deleted
GONE = (404, 410)


def create_google_flow(config, code_verifier=None):
    """Build OAuth Flow. If ``code_verifier`` is set (callback step), PKCE must match /authorize."""
    session_kwargs = {}
    if code_verifier is not None:
        session_kwargs["code_verifier"] = code_verifier
        session_kwargs["autogenerate_code_verifier"] = False
    else:
        # Omitting this makes from_client_config pass None, which disables PKCE generation.
        session_kwargs["autogenerate_code_verifier"] = True

    flow = Flow.from_client_config(
        {
            "web": {
                "client_id": config["GOOGLE_CLIENT_ID"],
                "client_secret": config["GOOGLE_CLIENT_SECRET"],
                "redirect_uris": config["GOOGLE_REDIRECT_URI"],
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
            }
        },
        scopes=SCOPES,
        **session_kwargs,
    )
    flow.redirect_uri = config["GOOGLE_REDIRECT_URI"]
    return flow


def fetch_user_credentials():
    """The caller's Google credentials, refreshed when expired. None: they must connect."""
    data = session.get("credentials")
    if not data:
        return None
    # The cookie outlives a CMUCal sign-out, so tie it to the first person to use it.
    user_id = current_user().id
    if data.get("user_id", user_id) != user_id:
        session.pop("credentials")
        return None

    creds = Credentials.from_authorized_user_info(
        {
            **data,
            "client_id": current_app.config["GOOGLE_CLIENT_ID"],
            "client_secret": current_app.config["GOOGLE_CLIENT_SECRET"],
        }
    )
    if creds.expired:
        try:
            creds.refresh(Request())
        except RefreshError as e:
            if e.retryable:
                raise
            # Access was revoked in Google, or the grant expired
            session.pop("credentials")
            session["google_expired"] = user_id
            return None
    if creds.token != data["token"] or "user_id" not in data:
        session["credentials"] = {**credentials_to_dict(creds), "user_id": user_id}
    return creds


def build_calendar_service(credentials):
    return build("calendar", "v3", credentials=credentials)


def list_user_calendars(credentials):
    service = build_calendar_service(credentials)
    return service.calendarList().list().execute()["items"]


def fetch_events_for_calendars(credentials, calendar_ids):
    service = build_calendar_service(credentials)
    now = datetime.utcnow()  # don't change this, changing will cause error!
    time_min = (now - timedelta(days=90)).isoformat() + "Z"
    time_max = (now + timedelta(days=90)).isoformat() + "Z"
    all_events = []

    for cal_id in calendar_ids:
        try:
            events = []
            page_token = None
            while True:
                res = (
                    service.events()
                    .list(
                        calendarId=cal_id,
                        timeMin=time_min,
                        timeMax=time_max,
                        singleEvents=True,
                        orderBy="startTime",
                        pageToken=page_token,
                    )
                    .execute()
                )
                events.extend(res.get("items", []))
                page_token = res.get("nextPageToken")
                if not page_token:
                    break

            for event in events:
                start = event.get("start", {})
                end = event.get("end", {})
                is_all_day = "date" in start
                all_events.append(
                    {
                        "title": event.get("summary", "No Title"),
                        "start": start.get("dateTime") or start.get("date"),
                        "end": end.get("dateTime") or end.get("date"),
                        "allDay": is_all_day,
                        "calendarId": cal_id,
                    }
                )
        except Exception:
            log.exception("Error fetching a Google calendar")
            continue
    return all_events


def _recurrence_lines(rule, tz, is_all_day):
    """RFC 5545 lines for Google, with the same skipped and moved dates we show."""

    def dates(name, values):
        form = "VALUE=DATE" if is_all_day else f"TZID={tz.key}"
        fmt = "%Y%m%d" if is_all_day else "%Y%m%dT%H%M%S"
        return [f"{name};{form}:{v.astimezone(tz).strftime(fmt)}" for v in values]

    parts = [f"FREQ={rule.frequency.value}", f"INTERVAL={rule.interval or 1}"]
    if rule.count:
        parts.append(f"COUNT={rule.count}")
    elif rule.until:
        parts.append(
            f"UNTIL={rule.until.astimezone(tz):%Y%m%d}"
            if is_all_day
            else f"UNTIL={rule.until.astimezone(timezone.utc):%Y%m%dT%H%M%SZ}"
        )
    if rule.by_day:
        parts.append(f"BYDAY={','.join(rule.by_day)}")
    if rule.by_month:
        parts.append(f"BYMONTH={rule.by_month}")
    if rule.by_month_day:
        parts.append(f"BYMONTHDAY={rule.by_month_day}")

    moved = [
        o
        for o in rule.event_overrides
        if o.new_start and o.new_start != o.recurrence_date
    ]
    skipped = [x.exdate for x in rule.recurrence_exdates]
    skipped += [o.recurrence_date for o in moved]
    extra = [x.rdate for x in rule.recurrence_rdates] + [o.new_start for o in moved]
    return [
        "RRULE:" + ";".join(parts),
        *dates("EXDATE", skipped),
        *dates("RDATE", extra),
    ]


def google_event_body(event):
    tz = ZoneInfo(event.event_timezone)
    start = event.start_datetime.astimezone(tz)
    duration = event.end_datetime - event.start_datetime
    body = {
        "summary": event.title,
        "location": event.location,
        "description": event.description,
    }
    if event.recurrence_rules:
        rule = event.recurrence_rules[0]
        # A section's start is often the first day of term, not a day it meets.
        start = next(iter(get_rrule_from_db_rule(rule, tz)), start)
        body["recurrence"] = _recurrence_lines(rule, tz, event.is_all_day)
    end = start + duration
    if event.is_all_day:
        body["start"] = {"date": start.date().isoformat()}
        body["end"] = {"date": end.date().isoformat()}
    else:
        body["start"] = {"dateTime": start.isoformat(), "timeZone": tz.key}
        body["end"] = {"dateTime": end.isoformat(), "timeZone": tz.key}
    return body


def add_event(credentials, body, calendar_id):
    service = build_calendar_service(credentials)
    return service.events().insert(calendarId=calendar_id, body=body).execute()


def delete_event(credentials, event_id, calendar_id):
    try:
        service = build_calendar_service(credentials)
        service.events().delete(calendarId=calendar_id, eventId=event_id).execute()
    except HttpError as e:
        if e.status_code not in GONE:
            raise


def calendar_exists(credentials, calendar_id):
    service = build_calendar_service(credentials)
    try:
        service.calendars().get(calendarId=calendar_id).execute()
    except HttpError as e:
        if e.status_code not in GONE:
            raise
        return False
    return True


def create_cmucal_calendar(credentials):
    service = build("calendar", "v3", credentials=credentials)
    calendar = {"summary": "CMUCal", "timeZone": "America/New_York"}
    created_calendar = service.calendars().insert(body=calendar).execute()
    return created_calendar["id"]


def credentials_to_dict(credentials):
    # The session cookie is signed, not encrypted, so keep the app's own secret out.
    return json.loads(credentials.to_json(strip=["client_id", "client_secret"]))


def synced_event_to_dict(event):
    return {
        "id": event.id,
        "user_id": event.user_id,
        "local_event_id": event.local_event_id,
        "google_event_id": event.google_event_id,
        "title": event.title,
        "start": event.start,
        "end": event.end,
        "synced_at": event.synced_at.isoformat() if event.synced_at else None,
    }


def google_connection_expired():
    """Whether the caller's connection ended without them asking for it."""
    return session.get("google_expired") == current_user().id


def revoke_user_google_credentials():
    session.pop("google_expired", None)
    creds = session.get("credentials")
    if not creds:
        return
    # Revoking the refresh token ends the whole grant; the access token may have expired.
    resp = requests.post(
        "https://oauth2.googleapis.com/revoke",
        data={"token": creds.get("refresh_token") or creds["token"]},
        timeout=10,
    )
    # 400 means the token is already revoked or expired
    if resp.status_code != 400:
        resp.raise_for_status()

    session.pop("credentials", None)
