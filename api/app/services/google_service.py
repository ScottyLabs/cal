# # handles API logic (Google Calendar)
import hashlib
import json
import logging
import os
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, time, timedelta, timezone
from functools import partial
from time import monotonic
from zoneinfo import ZoneInfo

import requests
from flask import current_app, session
from google.auth.exceptions import RefreshError
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from sqlalchemy import and_, case, false, literal, or_, select, update
from sqlalchemy.orm import selectinload

from app.models.going import Going, day_of, going_occurrences
from app.models.google_event import (
    delete_google_events_for_user,
    get_google_events_for_user,
    last_ends,
    save_google_event,
)
from app.models.models import (
    Event,
    EventOccurrence,
    RecurrenceRule,
    SyncedEvent,
    User,
)
from app.models.recurrence_rule import get_rrule_from_db_rule
from app.models.user import update_user_calendar_id
from app.services.calendar_file import for_other_calendars
from app.utils.auth import me
from app.utils.date import ensure_aware_datetime

log = logging.getLogger(__name__)

SCOPES = ["https://www.googleapis.com/auth/calendar"]
# Google can also name what someone allowed before. has_all_scopes() looks whether anything is missing.
os.environ["OAUTHLIB_RELAX_TOKEN_SCOPE"] = "1"


# Google's answers for something the user already deleted
GONE = (404, 410)

CAMPUS_TZ = ZoneInfo("America/New_York")

# Our name, in the private properties of an event we made, for its local_event_id.
OUR_ID = "cmucalId"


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


def has_all_scopes(credentials) -> bool:
    """Whether the person allowed all of it. Google lets them untick a part."""
    return set(SCOPES) <= set(credentials.granted_scopes or SCOPES)


def fetch_user_credentials():
    """The caller's Google credentials, refreshed when expired. None: they must connect."""
    data = session.get("credentials")
    if not data:
        return None
    # The cookie outlives a CMUCal sign-out, so tie it to the first person to use it.
    user_id = me().id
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


# For all calendars that someone wants to see, in seconds.
PATIENCE = 20


def _is_declined(event: dict) -> bool:
    """Whether the person said that they are not coming."""
    return any(
        guest.get("self") and guest.get("responseStatus") == "declined"
        for guest in event.get("attendees", [])
    )


def fetch_events_for_calendars(credentials, calendar_ids, first, last):
    """Their events, and the ids of the calendars that could not be read in time."""
    stop_at = monotonic() + PATIENCE
    service = build_calendar_service(credentials)
    all_events, failed = [], []

    for cal_id in calendar_ids:
        try:
            events = []
            page_token = None
            while True:
                if monotonic() > stop_at:
                    raise TimeoutError
                res = (
                    service.events()
                    .list(
                        calendarId=cal_id,
                        timeMin=first.isoformat(),
                        timeMax=last.isoformat(),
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
                if _is_declined(event):
                    continue
                start = event.get("start", {})
                end = event.get("end", {})
                is_all_day = "date" in start
                all_events.append(
                    {
                        "id": event["id"],
                        "title": event.get("summary", "(No title)"),
                        "start": start.get("dateTime") or start.get("date"),
                        "end": end.get("dateTime") or end.get("date"),
                        "allDay": is_all_day,
                        "location": event.get("location", ""),
                        # Google calls it "Show as: Free".
                        "busy": event.get("transparency") != "transparent",
                        "repeats": "recurringEventId" in event,
                        "link": event.get("htmlLink"),
                        "calendarId": cal_id,
                    }
                )
        except Exception:
            log.exception("Error fetching a Google calendar")
            failed.append(cal_id)
    return all_events, failed


def _recurrence_lines(rule, tz, is_all_day, start, skipped_days):
    """RFC 5545 lines for Google. Dates with an override are left out: each is an event of its own."""

    def dates(name, values):
        form = "VALUE=DATE" if is_all_day else f"TZID={tz.key}"
        fmt = "%Y%m%d" if is_all_day else "%Y%m%dT%H%M%S"
        return [f"{name};{form}:{v.astimezone(tz).strftime(fmt)}" for v in values]

    frequency = rule.frequency and rule.frequency.value
    parts = [f"FREQ={frequency}", f"INTERVAL={rule.interval or 1}"]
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

    left_out = {x.exdate for x in rule.recurrence_exdates}
    left_out |= {o.recurrence_date for o in rule.event_overrides}
    left_out |= {datetime.combine(day, start.time(), tz) for day in skipped_days}
    extra = {
        x.rdate
        for x in rule.recurrence_rdates
        if day_of(x.rdate, tz.key) not in skipped_days
    }
    return [
        *(["RRULE:" + ";".join(parts)] if frequency else []),
        *dates("EXDATE", sorted(left_out)),
        *dates("RDATE", sorted(extra)),
    ]


def _event_body(event, shown, start, end):
    """`shown` has the title, place and description: the event, or one occurrence of it."""
    tz = ZoneInfo(event.event_timezone)
    start, end = start.astimezone(tz), end.astimezone(tz)
    title, location, description = for_other_calendars(event, shown)
    body = {
        "summary": title,
        "location": location,
        "description": description,
        "recurrence": None,
    }
    # Google merges an update into what it has, so what does not apply has to be null.
    if event.is_all_day:
        # Google's end date is exclusive.
        last = max(end.date(), start.date() + timedelta(days=1))
        body["start"] = {"date": start.date().isoformat()}
        body["end"] = {"date": last.isoformat()}
        unused = {"dateTime": None, "timeZone": None}
    else:
        body["start"] = {"dateTime": start.isoformat(), "timeZone": tz.key}
        body["end"] = {"dateTime": end.isoformat(), "timeZone": tz.key}
        unused = {"date": None}
    body["start"] |= unused
    body["end"] |= unused
    return body


def google_event_body(event, skipped_days=frozenset()):
    """A whole event, without the dates that have an override and the days the student skips."""
    if not event.recurrence_rules:
        return _event_body(event, event, event.start_datetime, event.end_datetime)
    tz = ZoneInfo(event.event_timezone)
    rule = event.recurrence_rules[0]
    # A section's start is often the first day of term, not a day it meets.
    start = next(
        iter(get_rrule_from_db_rule(rule, tz)), event.start_datetime.astimezone(tz)
    )
    end = start + (event.end_datetime - event.start_datetime)
    body = _event_body(event, event, start, end)
    body["recurrence"] = _recurrence_lines(
        rule, tz, event.is_all_day, start, skipped_days
    )
    return body


@dataclass
class GoogleCopy:
    """An event as Google should have it, with the first start and the last end of its dates."""

    body: dict
    start: datetime
    end: datetime

    @property
    def fingerprint(self) -> str:
        return hashlib.sha256(
            json.dumps(self.body, sort_keys=True).encode()
        ).hexdigest()


def google_copies(db, going: Going) -> dict[str, GoogleCopy]:
    """What the student goes to, by local_event_id.

    That is "<event id>" for a whole event, and "<event id>/<day>" for one date of a repeating event that they do not go to every time or that has an override.
    """
    rule = selectinload(Event.recurrence_rules)
    events = {
        event.id: event
        for event in db.scalars(
            select(Event)
            .where(Event.id.in_(going.event_ids))
            .options(
                rule.selectinload(RecurrenceRule.event_overrides),
                rule.selectinload(RecurrenceRule.recurrence_exdates),
                rule.selectinload(RecurrenceRule.recurrence_rdates),
            )
        )
    }
    overridden = {
        (event.id, override.new_start or override.recurrence_date)
        for event in events.values()
        for rule in event.recurrence_rules
        for override in rule.event_overrides
    }

    copies = {}
    whole: dict[int, list[EventOccurrence]] = defaultdict(list)
    for o in going_occurrences(db, going):
        event = events[o.event_id]
        if not event.recurrence_rules or (
            event.id in going.series and (event.id, o.start_datetime) not in overridden
        ):
            whole[event.id].append(o)
            continue
        day = day_of(o.start_datetime, event.event_timezone)
        copies[f"{event.id}/{day}"] = GoogleCopy(
            _event_body(event, o, o.start_datetime, o.end_datetime),
            o.start_datetime,
            o.end_datetime,
        )
    for event_id, dates in whole.items():
        copies[str(event_id)] = GoogleCopy(
            google_event_body(events[event_id], going.skipped_days(event_id)),
            dates[0].start_datetime,
            dates[-1].end_datetime,
        )
    for key, copy in copies.items():
        copy.body["extendedProperties"] = {"private": {OUR_ID: key}}
    return copies


@dataclass
class Change:
    local_event_id: str
    # None: not in Google yet.
    google_event_id: str | None
    # None: to be deleted.
    copy: GoogleCopy | None
    row: SyncedEvent | None


# A sync that takes longer was cut off, for example by a deploy.
LONGEST_SYNC = timedelta(minutes=2)


def begin_sync(db, user_id: int, or_again: bool = True) -> datetime | None:
    """When this one began, or None while another one is at it: two at once would add the same events. That one then goes around once more, unless `or_again` is off. Nobody waits here, or a few people could keep every thread of the server waiting."""
    now = datetime.now(timezone.utc)
    is_free = or_(User.syncing_since.is_(None), User.syncing_since < now - LONGEST_SYNC)
    is_ours = db.scalar(
        update(User)
        .where(User.id == user_id)
        .values(
            syncing_since=case((is_free, now), else_=User.syncing_since),
            sync_again=and_(~is_free, or_(User.sync_again, literal(or_again))),
        )
        .returning(User.syncing_since == now),
        execution_options={"synchronize_session": False},
    )
    db.commit()
    return now if is_ours else None


def end_sync(db, user_id: int, since: datetime, has_failed: bool) -> datetime | None:
    """When the next round began, if another one is wanted. One that has failed is not tried again before the next change."""
    now = datetime.now(timezone.utc)
    goes_on = false() if has_failed else User.sync_again
    db.rollback()
    next_round = db.scalar(
        update(User)
        .where(User.id == user_id, User.syncing_since == since)
        .values(syncing_since=case((goes_on, now)), sync_again=False)
        .returning(User.syncing_since),
        execution_options={"synchronize_session": False},
    )
    db.commit()
    return next_round and now


def sync_google_calendar(db, credentials, user, going: Going) -> dict[str, int]:
    """Makes the CMUCal calendar equal to what the student goes to, except for what ended before today.

    Call it between begin_sync() and end_sync(). The caller commits also when this raises, so that what Google already did is remembered.
    """
    service = build_calendar_service(credentials)
    copies = google_copies(db, going)
    db.commit()
    in_google = user.calendar_id and _events_in_calendar(service, user.calendar_id)
    if in_google is None:
        # Never made, deleted in Google, or another Google account is connected now.
        calendar_id = _create_cmucal_calendar(service)
        delete_google_events_for_user(db, user.id)
        update_user_calendar_id(user, calendar_id)
        in_google = {}

    counts = {"added": 0, "updated": 0, "removed": 0}

    def record(change: Change, google_event_id: str):
        if change.copy:
            save_google_event(
                db,
                change.row,
                user.id,
                change.local_event_id,
                google_event_id,
                change.copy,
            )
            counts["updated" if change.google_event_id else "added"] += 1
        else:
            if change.row:
                db.delete(change.row)
            counts["removed"] += 1

    changes = _google_changes(db, user.id, copies, in_google)
    db.commit()
    _send_changes(service, user.calendar_id, changes, record)
    return counts


def is_as_saved(row: SyncedEvent, copy: GoogleCopy) -> bool:
    """Whether the event still has the title and time it had when an early version saved it."""
    return (
        row.title == copy.body["summary"]
        and ensure_aware_datetime(row.start) == copy.start
    )


def _google_changes(
    db,
    user_id: int,
    copies: dict[str, GoogleCopy],
    in_google: dict[str, str | None],
) -> list[Change]:
    today = datetime.combine(datetime.now(CAMPUS_TZ), time(), CAMPUS_TZ)
    # Early versions could save an event twice. Of those, keep one that is still in Google.
    rows = sorted(
        get_google_events_for_user(db, user_id),
        key=lambda row: row.google_event_id not in in_google,
    )
    known = [(row.local_event_id, row.google_event_id, row) for row in rows]
    recorded = {row.local_event_id for row in rows}
    # Added by a sync that was cut off before it could record it.
    known += [
        (key, google_event_id, None)
        for google_event_id, key in in_google.items()
        if key and key not in recorded
    ]
    # Rows from before fingerprints have the end of the first date only.
    ends = last_ends(db, [r.local_event_id for r in rows if not r.fingerprint])

    def has_ended(key: str, row: SyncedEvent | None) -> bool:
        if row and not row.fingerprint and key not in ends:
            # Its event is deleted, and it may have repeated until any day.
            return False
        end = ends.get(key)
        if not end and row and row.end:
            end = ensure_aware_datetime(row.end)
        return end is not None and end <= today

    changes = []
    seen = set()
    deleted_by_student = set()
    for key, google_event_id, row in known:
        copy = copies.get(key) if key not in seen else None
        seen.add(key)
        if not copy:
            if not has_ended(key, row):
                changes.append(Change(key, google_event_id, None, row))
        elif google_event_id not in in_google:
            deleted_by_student.add(key)
        elif copy.end > today and not (row and row.fingerprint == copy.fingerprint):
            if row and not row.fingerprint and is_as_saved(row, copy):
                # The student may have edited it in Google since, which a patch would undo.
                row.fingerprint = copy.fingerprint
            else:
                changes.append(Change(key, google_event_id, copy, row))

    changes += [
        Change(key, None, copy, None)
        for key, copy in copies.items()
        if key not in seen
        and copy.end > today
        # A date of a series that they deleted.
        and key.split("/")[0] not in deleted_by_student
    ]
    return changes


def _send_changes(service, calendar_id: str, changes: list[Change], record) -> None:
    """Calls record(change, Google's event id) for every change that Google made."""
    events = service.events()
    while changes:
        failed = []

        def answered(change, _request_id, response, error):
            is_gone = change.google_event_id and error and error.status_code in GONE
            if error and not is_gone:
                failed.append((change, error))
            else:
                record(change, change.google_event_id or response["id"])

        batch = service.new_batch_http_request()
        for change in changes:
            if change.copy and not change.google_event_id:
                request = events.insert(calendarId=calendar_id, body=change.copy.body)
            elif change.copy:
                # Not update(), which would reset the color and reminders the student chose.
                request = events.patch(
                    calendarId=calendar_id,
                    eventId=change.google_event_id,
                    body=change.copy.body,
                )
            else:
                request = events.delete(
                    calendarId=calendar_id, eventId=change.google_event_id
                )
            batch.add(request, callback=partial(answered, change))
        batch.execute()

        # Google may refuse a part of a large batch for its rate, so go on while some get through.
        if len(failed) == len(changes):
            raise failed[0][1]
        changes = [change for change, _ in failed]


def _events_in_calendar(service, calendar_id: str) -> dict[str, str | None] | None:
    """Our id, if we made it, of every event by Google's id. None: there is no such calendar."""
    events = service.events()
    request = events.list(
        calendarId=calendar_id,
        maxResults=2500,
        fields="nextPageToken,items(id,recurringEventId,extendedProperties/private)",
    )
    found = {}
    try:
        while request:
            page = request.execute()
            for item in page.get("items", []):
                # A single date the student changed in Google repeats the properties of its series.
                if "recurringEventId" not in item:
                    ours = item.get("extendedProperties", {}).get("private", {})
                    found[item["id"]] = ours.get(OUR_ID)
            request = events.list_next(request, page)
    except HttpError as e:
        if e.status_code not in GONE:
            raise
        return None
    return found


def _create_cmucal_calendar(service) -> str:
    calendar = {"summary": "CMU Cal", "timeZone": CAMPUS_TZ.key}
    return service.calendars().insert(body=calendar).execute()["id"]


def remove_calendar(credentials, calendar_id: str) -> None:
    """The one that we made in their account. They can have deleted it themselves."""
    try:
        service = build_calendar_service(credentials)
        service.calendars().delete(calendarId=calendar_id).execute()
    except HttpError as e:
        if e.status_code not in GONE:
            raise


def credentials_to_dict(credentials):
    # The session cookie is signed, not encrypted, so keep the app's own secret out.
    return json.loads(credentials.to_json(strip=["client_id", "client_secret"]))


def google_connection_expired():
    """Whether the caller's connection ended without them asking for it."""
    return session.get("google_expired") == me().id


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
