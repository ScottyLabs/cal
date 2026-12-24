# routes requests and coordinates services/models
import logging

from flask import Blueprint, current_app, g, jsonify, redirect, request, session

from app.api.schedule import find_user_schedule
from app.models.going import schedule_going
from app.models.models import User
from app.services.google_service import (
    create_google_flow,
    credentials_to_dict,
    fetch_events_for_calendars,
    fetch_user_credentials,
    google_connection_expired,
    list_user_calendars,
    revoke_user_google_credentials,
    sync_google_calendar,
)
from app.utils.auth import current_user, public

log = logging.getLogger(__name__)

google_bp = Blueprint("google", __name__)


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
@google_bp.route("/authorize")
@public
def authorize():
    session.pop("credentials", None)
    session.pop("oauth_code_verifier", None)
    redirect_url = _safe_redirect(request.args.get("redirect"))
    log.debug("Google authorize, post-auth redirect: %s", redirect_url)
    flow = create_google_flow(current_app.config)
    authorization_url, state = flow.authorization_url(
        access_type="offline", prompt="consent"
    )
    session["state"] = state
    # PKCE: token exchange must send the same verifier used in authorization_url (new Flow on callback).
    if flow.code_verifier:
        session["oauth_code_verifier"] = flow.code_verifier
    session["post_auth_redirect"] = redirect_url
    return redirect(authorization_url)


@google_bp.route("/unauthorize", methods=["DELETE", "OPTIONS"])
def unauthorize_google():
    try:
        revoke_user_google_credentials()
        return jsonify({"message": "Google account unauthorized"}), 200
    except Exception:
        log.exception("unauthorize_google failed")
        return jsonify({"error": "Could not disconnect Google"}), 502


@google_bp.route("/oauth/callback")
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
        # Includes a user who unticked some of the calendar permissions.
        log.exception("Google token exchange failed")
        return redirect(redirect_url)
    session["credentials"] = credentials_to_dict(flow.credentials)
    session.pop("google_expired", None)
    # Otherwise the connection is lost whenever the browser is closed.
    session.permanent = True
    return redirect(redirect_url)


@google_bp.route("/calendar/status")
def calendar_status():
    authorized = fetch_user_credentials() is not None
    return jsonify({"authorized": authorized, "expired": google_connection_expired()})


@google_bp.route("/sync", methods=["POST"])
def sync():
    """Makes the CMUCal calendar in Google equal to what the student goes to in one schedule.

    That is the one they last changed something in, so that only looking at another one leaves Google alone: {"schedule_id", "changed"}.
    """
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Body must be a JSON object"}), 400
    if not isinstance(data.get("schedule_id"), int | None):
        return jsonify({"error": "schedule_id must be an integer"}), 400
    creds = fetch_user_credentials()
    if not creds:
        return jsonify({"error": "Unauthorized"}), 401

    db = g.db
    try:
        # One sync at a time for each student. key_share lets them save changes meanwhile.
        user = db.get(
            User,
            current_user().id,
            with_for_update={"key_share": True},
            populate_existing=True,
        )
        schedule = find_user_schedule(db, user, data.get("schedule_id"))
        if not schedule:
            return jsonify({"error": "Schedule not found"}), 404
        kept = user.google_schedule_id and find_user_schedule(
            db, user, user.google_schedule_id
        )
        if kept and not data.get("changed"):
            schedule = kept
        user.google_schedule_id = schedule.id
        try:
            counts = sync_google_calendar(db, creds, user, schedule_going(db, schedule))
        finally:
            db.commit()
        return jsonify(counts)
    except Exception:
        log.exception("sync failed")
        return jsonify({"error": "Internal server error"}), 500


@google_bp.route("/calendars", methods=["GET"])
def list_calendars():
    """The student's other calendars, without the one we made."""
    creds = fetch_user_credentials()
    if not creds:
        return jsonify({"error": "Unauthorized"}), 401
    ours = current_user().calendar_id
    return jsonify([c for c in list_user_calendars(creds) if c["id"] != ours])


@google_bp.route("/calendar/events/bulk", methods=["POST"])
def bulk_events():
    data = request.get_json(silent=True)
    calendar_ids = data.get("calendarIds") if isinstance(data, dict) else None
    if not isinstance(calendar_ids, list):
        return jsonify({"error": "calendarIds must be a list"}), 400
    creds = fetch_user_credentials()
    if not creds:
        return jsonify({"error": "Unauthorized"}), 401
    return jsonify(fetch_events_for_calendars(creds, calendar_ids))
