"""The connection to Google Calendar."""

import logging
from collections import Counter

from flask import Blueprint, abort, current_app, g, jsonify, redirect, request, session

from app.api.request import body, one_at_a_time, short_list, weeks_arg
from app.models.going import schedule_going
from app.models.models import User
from app.models.schedule import current_schedule
from app.services.google_service import (
    begin_sync,
    create_google_flow,
    credentials_to_dict,
    end_sync,
    fetch_events_for_calendars,
    fetch_user_credentials,
    google_connection_expired,
    has_all_scopes,
    list_user_calendars,
    revoke_user_google_credentials,
    sync_google_calendar,
)
from app.utils.auth import me, public

log = logging.getLogger(__name__)

google_bp = Blueprint("google", __name__)

MAX_CALENDARS = 50


@google_bp.before_request
def end_transaction():
    """The one in which the person was found. None stays open while Google answers."""
    g.db.commit()


def _safe_redirect(url):
    """Only send the browser back to one of our own frontends (CORS allowlist)."""
    fallback = current_app.config["FRONTEND_REDIRECT_URI"]
    if not url:
        return fallback
    allowed = current_app.config.get("CORS_ORIGINS", [])
    if any(url == o or url.startswith(o.rstrip("/") + "/") for o in allowed):
        return url
    return fallback


# /authorize and /oauth/callback are top-level browser navigations (to and from
# Google), which cannot carry a bearer token. They touch only the Flask session cookie holding Google credentials, never a CMUCal user.
@google_bp.get("/google/authorize")
@public
def authorize():
    session.pop("credentials", None)
    session.pop("oauth_code_verifier", None)
    redirect_url = _safe_redirect(request.args.get("redirect"))
    log.debug("Google authorize, post-auth redirect: %s", redirect_url)
    flow = create_google_flow(current_app.config)
    # Our Google project is only for accounts of the university. Google blocks any other one without a word about it, so people always choose, and "*" leaves out personal ones.
    authorization_url, state = flow.authorization_url(
        access_type="offline", prompt="select_account consent", hd="*"
    )
    session["state"] = state
    # PKCE: token exchange must send the same verifier used in authorization_url (new Flow on callback).
    if flow.code_verifier:
        session["oauth_code_verifier"] = flow.code_verifier
    session["post_auth_redirect"] = redirect_url
    return redirect(authorization_url)


@google_bp.delete("/google/unauthorize")
def unauthorize_google():
    try:
        revoke_user_google_credentials()
        # The next account has other calendars.
        me().google_shown = None
        g.db.commit()
        return jsonify({"message": "Google account unauthorized"}), 200
    except Exception:
        log.exception("unauthorize_google failed")
        abort(502, "Could not disconnect Google")


@google_bp.delete("/google/session")
@public
def leave():
    """At sign-out, so that whoever uses this browser next does not have the access. The grant itself stays, for the other devices of the person."""
    session.clear()
    return "", 204


@google_bp.get("/google/oauth/callback")
@public
def oauth2callback():
    state = session.pop("state", None)
    code_verifier = session.pop("oauth_code_verifier", None)
    redirect_url = session.pop(
        "post_auth_redirect", current_app.config["FRONTEND_REDIRECT_URI"]
    )
    code = request.args.get("code")
    # A reused or expired link, or Cancel on Google's screen, has nothing to exchange.
    if not state or request.args.get("state") != state or not code:
        return redirect(redirect_url)

    flow = create_google_flow(current_app.config, code_verifier=code_verifier)
    try:
        flow.fetch_token(code=code)
    except Exception:
        log.exception("Google token exchange failed")
        return redirect(redirect_url)
    if not has_all_scopes(flow.credentials):
        return redirect(redirect_url)
    session["credentials"] = credentials_to_dict(flow.credentials)
    session.pop("google_expired", None)
    # Otherwise the connection is lost whenever the browser is closed.
    session.permanent = True
    return redirect(redirect_url)


@google_bp.get("/google/calendar/status")
def calendar_status():
    """`shown`: the ids of the calendars that the person chose to see here, on any device. Null without a choice."""
    authorized = fetch_user_credentials() is not None
    return jsonify(
        {
            "authorized": authorized,
            "expired": google_connection_expired(),
            "shown": me().google_shown,
        }
    )


@google_bp.put("/google/calendars/shown")
def choose_calendars():
    """{"ids": [...]}"""
    me().google_shown = short_list(body(), "ids", str, MAX_CALENDARS)
    g.db.commit()
    return "", 204


@google_bp.post("/google/sync")
def sync():
    """Makes the CMUCal calendar in Google equal to what the student goes to this semester. While another sync is at it, that one goes around once more, and the answer is 202 at once: the calendar is not equal yet."""
    creds = fetch_user_credentials()
    if not creds:
        abort(401, "Unauthorized")

    db, user_id = g.db, me().id
    since = begin_sync(db, user_id)
    if not since:
        return jsonify({"is_synced": False}), 202
    counts: Counter[str] = Counter()
    while since:
        has_failed = True
        try:
            with one_at_a_time("sync"):
                counts.update(_sync_once(db, creds, user_id))
            has_failed = False
        finally:
            since = end_sync(db, user_id, since, has_failed)
    return jsonify({"is_synced": True, **counts})


def _sync_once(db, creds, user_id: int) -> dict[str, int]:
    # The sync before may have made the calendar.
    user = db.get_one(User, user_id, populate_existing=True)
    schedule = current_schedule(db, user)
    try:
        return sync_google_calendar(db, creds, user, schedule_going(db, schedule))
    finally:
        db.commit()


@google_bp.get("/google/calendars")
def list_calendars():
    """The student's other calendars, without the one we made."""
    creds = fetch_user_credentials()
    if not creds:
        abort(401, "Unauthorized")
    ours = me().calendar_id
    return jsonify([c for c in list_user_calendars(creds) if c["id"] != ours])


@google_bp.post("/google/calendar/events/bulk")
def bulk_events():
    """The events of {"calendarIds"} from `start` up to `end`, as in get_calendar()."""
    first, last = weeks_arg()
    calendar_ids = short_list(body(), "calendarIds", str, MAX_CALENDARS)
    creds = fetch_user_credentials()
    if not creds:
        abort(401, "Unauthorized")
    with one_at_a_time("calendars"):
        events, failed = fetch_events_for_calendars(creds, calendar_ids, first, last)
    # `failed`: the calendars that could not be read, whose events are missing.
    return jsonify({"events": events, "failed": failed})
