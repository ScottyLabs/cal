# routes requests and coordinates services/models
import logging

from flask import Blueprint, current_app, g, jsonify, redirect, request, session

from app.models.event import get_event_by_id
from app.models.google_event import (
    delete_google_event_by_local_id,
    delete_google_events_for_user,
    get_google_event_by_local_id,
    save_google_event,
)
from app.models.user import update_user_calendar_id
from app.services.google_service import (
    add_event,
    calendar_exists,
    create_cmucal_calendar,
    create_google_flow,
    credentials_to_dict,
    delete_event,
    fetch_events_for_calendars,
    fetch_user_credentials,
    google_connection_expired,
    google_event_body,
    list_user_calendars,
    revoke_user_google_credentials,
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


@google_bp.route("/calendars/init", methods=["POST"])
def ensure_calendar():
    db = g.db
    try:
        user = current_user()
        creds = fetch_user_credentials()
        if not creds:
            return jsonify({"error": "Unauthorized"}), 401
        created = False
        # Deleted in Google, or another Google account is connected now
        if user.calendar_id and not calendar_exists(creds, user.calendar_id):
            update_user_calendar_id(user, None)
            delete_google_events_for_user(db, user.id)
        if not user.calendar_id:
            calendar_id = create_cmucal_calendar(creds)
            update_user_calendar_id(user, calendar_id)
            created = True
            log.info("Created a CMUCal Google calendar for users.id=%s", user.id)
            db.commit()
        return jsonify({"calendar_id": user.calendar_id, "created": created}), 200

    except Exception:
        log.exception("ensure_calendar failed")
        return jsonify({"error": "Internal server error"}), 500


@google_bp.route("/calendars", methods=["GET"])
def list_calendars():
    creds = fetch_user_credentials()
    if not creds:
        return jsonify({"error": "Unauthorized"}), 401
    return jsonify(list_user_calendars(creds))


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


@google_bp.route("/calendar/events/add", methods=["POST"])
def add_event_route():
    db = g.db
    try:
        data = request.get_json(silent=True)
        event_id = data.get("local_event_id") if isinstance(data, dict) else None
        if not isinstance(event_id, int):
            return jsonify({"error": "local_event_id must be an integer"}), 400
        event = get_event_by_id(db, event_id)
        if not event:
            return jsonify({"error": "Event not found"}), 404

        creds = fetch_user_credentials()
        if not creds:
            return jsonify({"error": "Unauthorized"}), 401

        user = current_user()
        if not user.calendar_id:
            return jsonify({"error": "User or calendar not found"}), 400

        synced = get_google_event_by_local_id(db, user.id, str(event.id))
        if not synced:
            body = google_event_body(event)
            synced = save_google_event(
                db=db,
                user_id=user.id,
                local_event_id=str(event.id),
                google_event_id=add_event(creds, body, user.calendar_id)["id"],
                title=event.title,
                start=event.start_datetime.isoformat(),
                end=event.end_datetime.isoformat(),
            )
            db.commit()

        return jsonify({"googleEventId": synced.google_event_id})

    except Exception:
        log.exception("add_event_route failed")
        return jsonify({"error": "Internal server error"}), 500


@google_bp.route("/calendar/events/<local_event_id>", methods=["DELETE"])
def delete_event_route(local_event_id):
    db = g.db
    try:
        creds = fetch_user_credentials()
        if not creds:
            return jsonify({"error": "Unauthorized"}), 401

        user = current_user()
        if not user.calendar_id:
            return jsonify({"error": "User or calendar not found"}), 400

        record = get_google_event_by_local_id(db, user.id, local_event_id)
        if not record:
            return jsonify({"error": "No matching event found"}), 404

        calendar_id = user.calendar_id

        delete_event(creds, record.google_event_id, calendar_id)
        delete_google_event_by_local_id(db, user.id, local_event_id)
        db.commit()

        return jsonify({"status": "deleted"})

    except Exception:
        log.exception("delete_event_route failed")
        return jsonify({"error": "Internal server error"}), 500
