import logging
import re
import threading
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, g, jsonify, request
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import joinedload

from app.errors.ical import ICalFetchError
from app.models.calendar_source import create_calendar_source
from app.models.category import category_to_dict, get_category_by_id
from app.models.enums import FrequencyType
from app.models.event import get_event_by_id, save_event
from app.models.event_occurrence import (
    populate_event_occurrences,
    regenerate_event_occurrences_by_event_ids,
    save_event_occurrence,
)
from app.models.event_page import event_page, find_date
from app.models.event_tag import delete_event_tag, get_tags_by_event, save_event_tag
from app.models.going import anyone_goes, day_of, who_goes
from app.models.models import (
    CalendarSource,
    Category,
    Event,
    EventOccurrence,
    EventOverride,
    EventTag,
    Organization,
    RecurrenceExdate,
    RecurrenceOverride,
    RecurrenceRdate,
    RecurrenceRule,
    User,
    UserSavedEvent,
)
from app.models.organization import default_category_id, own_host
from app.models.recurrence_rule import (
    add_recurrence_rule,
    move_recurrence,
    recurrence_rule_to_dict,
    save_recurrence_rule,
)
from app.models.schedule_sections import SOC_SOURCE_URL
from app.models.tag import get_all_tags, get_tag_by_name, save_tag
from app.models.user import name_of
from app.services.calendar_sync import import_calendar, next_sync
from app.services.ical import (
    SECRET_LINK_MESSAGE,
    is_secret_google_link,
    preview_ical_feed,
)
from app.utils.auth import (
    accepts_service_token,
    can_edit_category,
    can_manage_org,
    current_user,
    forbidden,
    is_org_member,
    is_site_admin,
    public,
    runs_category,
    site_admin_or_service_required,
    site_admin_required,
)
from app.utils.date import (
    DEFAULT_TZ,
    _parse_iso_aware,
    ensure_aware_datetime,
    parse_day,
)

log = logging.getLogger(__name__)

events_bp = Blueprint("events", __name__)

# The columns a PATCH may write. The update modal echoes others back unchanged, so they are skipped rather than rejected.
EDITABLE_EVENT_FIELDS = {
    "title",
    "description",
    "start_datetime",
    "end_datetime",
    "is_all_day",
    "event_timezone",
    "location",
    "source_url",
    "semester",
    "event_type",
    "category_id",
    "guest_list",
}

MAX_LENGTHS = {
    "title": 200,
    "location": 200,
    "description": 5000,
    "source_url": 2000,
    "semester": 50,
    "event_type": 50,
}
MAX_TAGS = 10
MAX_TAG_LENGTH = 50
MAX_TIMES = 200
MAX_AGE = timedelta(days=5 * 365)
OWN_EVENTS_PER_DAY = 10

CAMPUS_WEEKS_AHEAD = 6
FULL_WEEK = 10
CAMPUS_EVENTS_PER_DAY = 6


# The routes answer any exception with a 500, including the 400/415 that get_json() raises on a bad body, so check it before they run.
@events_bp.before_request
def require_json_object():
    if request.method in ("POST", "PATCH") and not isinstance(
        request.get_json(silent=True), dict
    ):
        return jsonify({"error": "Body must be a JSON object"}), 400


def _category_in_org(db, org_id, category_id) -> bool:
    try:
        org_id, category_id = int(org_id), int(category_id)
    except (TypeError, ValueError):
        return False
    return (
        db.query(Category.id)
        .filter(Category.id == category_id, Category.org_id == org_id)
        .first()
        is not None
    )


def _default_event_type(db, org_id):
    """Clubs and people post club events; courses and departments post academic ones."""
    org = db.get(Organization, int(org_id))
    return "CLUB" if org.type in ("CLUB", "PERSON") else "ACADEMIC"


def _hosted_enough_today(db, org_id) -> bool:
    """Whether this is a person who added as many events of their own as one can in a day."""
    if db.get(Organization, org_id).type != "PERSON":
        return False
    recent = db.query(Event).filter(
        Event.org_id == org_id,
        Event.created_at > datetime.now(timezone.utc) - timedelta(days=1),
    )
    return recent.count() >= OWN_EVENTS_PER_DAY


def _can_import(db, org_id, category_id) -> bool:
    """Whole calendars are for clubs and courses. People add their own events one by one, a few a day."""
    return (
        can_edit_category(db, org_id, category_id)
        and db.get(Organization, int(org_id)).type != "PERSON"
    )


def _fields_error(fields: dict) -> str | None:
    """What is wrong with the columns of an event that a person writes."""
    for name, limit in MAX_LENGTHS.items():
        value = fields.get(name)
        if value is None:
            continue
        if not isinstance(value, str):
            return f"{name} must be text"
        if len(value) > limit:
            return f"{name} can have at most {limit} characters"
    for name in ("is_all_day", "guest_list"):
        if not isinstance(fields.get(name, False), bool):
            return f"{name} must be true or false"
    link = fields.get("source_url")
    # That of the catalog would make it a class section.
    if link and (not re.match(r"https?://", link, re.I) or link == SOC_SOURCE_URL):
        return "source_url must be a web address"


def _tags_error(names: list) -> str | None:
    if len(names) > MAX_TAGS:
        return f"An event can have at most {MAX_TAGS} tags"
    if any(not isinstance(n, str) or len(n) > MAX_TAG_LENGTH for n in names):
        return f"A tag is text of at most {MAX_TAG_LENGTH} characters"


def _recurrence_error(recurrence: dict, start: datetime) -> str | None:
    if recurrence.get("frequency") not in FrequencyType.__members__:
        return "Invalid recurrence frequency"
    count = recurrence.get("count")
    if count is not None and not (isinstance(count, int) and 1 <= count <= MAX_TIMES):
        return f"An event can repeat 1 to {MAX_TIMES} times"
    return _repeating_start_error(start)


# Each of its dates is stored.
def _repeating_start_error(start: datetime) -> str | None:
    if start < datetime.now(timezone.utc) - MAX_AGE:
        return "An event that repeats cannot start more than 5 years ago"


def _end_before_start_error(start, end):
    if end < start:
        return jsonify({"error": "end_datetime is before start_datetime"}), 400


def _has_dates(db, event_id) -> bool:
    return db.query(EventOccurrence.id).filter_by(event_id=event_id).first() is not None


@events_bp.route("/create_event", methods=["POST"])
def create_event_record():
    """Without an `org_id` the person hosts it under their own name; without a `category_id` it goes into the first one of the host."""
    db = g.db
    try:
        data = request.get_json()
        title = data.get("title")
        description = data.get("description", None)
        start_datetime = data.get("start_datetime")
        end_datetime = data.get("end_datetime")
        is_all_day = data.get("is_all_day", False)
        event_timezone = data.get("event_timezone", None)
        location = data.get("location", None)
        semester = data.get("semester", None)
        source_url = data.get("source_url", None)
        event_type = data.get("event_type", None)
        guest_list = data.get("guest_list", False)
        org_id = data.get("org_id")
        category_id = data.get("category_id")
        event_tags = data.get("event_tags") or []
        recurrence = data.get("recurrence", None)

        if org_id is None and category_id is None:
            org_id = own_host(db, current_user()).id
        try:
            org_id = int(org_id)
        except (TypeError, ValueError):
            return jsonify({"error": "org_id must be an integer"}), 400
        if category_id is None:
            if not is_org_member(db, org_id):
                return forbidden()
            if not db.get(Organization, org_id):
                return jsonify({"error": "Organization not found"}), 404
            category_id = default_category_id(db, org_id, current_user())
        if not _category_in_org(db, org_id, category_id):
            return jsonify({"error": "Category does not belong to that org"}), 400
        if not can_edit_category(db, org_id, category_id):
            return forbidden()

        if _hosted_enough_today(db, org_id):
            return jsonify(
                {"error": f"You can add {OWN_EVENTS_PER_DAY} events of your own a day"}
            ), 429

        if (
            not title
            or not start_datetime
            or not end_datetime
            or not recurrence
            or not event_timezone
            or location is None
        ):
            return jsonify(
                {
                    "error": "Missing required fields: title, start_datetime, end_datetime, recurrence, event_timezone, location"
                }
            ), 400

        if error := _fields_error(data) or _tags_error(event_tags):
            return jsonify({"error": error}), 400
        try:
            start_datetime = ensure_aware_datetime(start_datetime)
            end_datetime = ensure_aware_datetime(end_datetime)
            ZoneInfo(event_timezone)
        except (AttributeError, KeyError, TypeError, ValueError):
            return jsonify(
                {"error": "Invalid start_datetime, end_datetime or event_timezone"}
            ), 400
        if error := _end_before_start_error(start_datetime, end_datetime):
            return error

        user_edited = [current_user().id]
        event = save_event(
            db,
            org_id=org_id,
            category_id=category_id,
            title=title,
            description=description,
            start_datetime=start_datetime,
            end_datetime=end_datetime,
            is_all_day=is_all_day,
            location=location,
            semester=semester,
            source_url=source_url,
            event_type=event_type or _default_event_type(db, org_id),
            user_edited=user_edited,
            event_timezone=event_timezone,
            guest_list=guest_list,
        )

        if not event:
            return jsonify({"error": "Event creation failed"}), 500

        if event_tags:
            for tag_name in event_tags:
                tag_name = tag_name.strip().lower()  # Normalize tag name to lowercase
                # first check if tag exists, if not create it
                tag = get_tag_by_name(db, tag_name)
                if not tag:
                    tag = save_tag(db, name=tag_name)
                # add tag to event
                if tag:
                    save_event_tag(db, event_id=event.id, tag_id=tag.id)
                else:
                    return jsonify({"error": f"Failed to save tag '{tag_name}'"}), 500

        if recurrence and recurrence != "ONETIME":
            recurrence_data = data.get("recurrence_data", {})
            if not recurrence_data:
                return jsonify({"error": "Missing recurrence data"}), 400
            if error := _recurrence_error(recurrence_data, start_datetime):
                return jsonify({"error": error}), 400
            rule = add_recurrence_rule(
                db,
                event_id=event.id,
                frequency=recurrence_data.get("frequency"),
                interval=recurrence_data.get("interval") or 1,
                start_datetime=start_datetime,
                count=recurrence_data.get("count", None),
                until=recurrence_data.get("until", None),
                by_day=recurrence_data.get("by_day", None),
                by_month_day=recurrence_data.get("by_month_day", None),
                by_month=recurrence_data.get("by_month", None),
            )
            occurrence_msg = populate_event_occurrences(db, event=event, rule=rule)
            if not _has_dates(db, event.id):
                return jsonify({"error": "The event would have no dates"}), 400
        else:
            if not recurrence == "EXCEPTION":
                event_saved_at = event.last_updated_at
            else:
                event_saved_at = datetime.now(timezone.utc)

            event_occurrence = save_event_occurrence(
                db,
                event_id=event.id,
                org_id=org_id,
                category_id=category_id,
                title=title,
                start_datetime=start_datetime,
                end_datetime=end_datetime,
                recurrence=recurrence,
                event_saved_at=event_saved_at,
                is_all_day=is_all_day,
                event_timezone=event.event_timezone,
                user_edited=user_edited,
                description=description,
                location=location,
                source_url=source_url,
            )
        db.commit()  # Only commit if all succeeded
        return jsonify({"status": "event created", "event_id": event.id}), 201
    except Exception:
        log.exception("create_event_record failed")

        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/read_gcal_link", methods=["POST"])
def read_gcal_link():
    db = g.db
    try:
        data = request.get_json()
        gcal_link = data.get("gcal_link")
        event_type = data.get("event_type", None)
        org_id = data.get("org_id")
        category_id = data.get("category_id")
        semester = data.get("semester", None)
        notes = data.get("notes", None)

        if not gcal_link or not org_id or not category_id:
            return jsonify({"error": "Missing gcal_link, org_id or category_id"}), 400
        if not _category_in_org(db, org_id, category_id):
            return jsonify({"error": "Category does not belong to that org"}), 400
        org_id, category_id = int(org_id), int(category_id)
        if not _can_import(db, org_id, category_id):
            return forbidden()
        if is_secret_google_link(gcal_link):
            return jsonify({"error": SECRET_LINK_MESSAGE}), 400
        event_type = event_type or _default_event_type(db, org_id)
        user = current_user()

        # Ensure CalendarSource exists - unique constraint is (category_id, url)
        calendar_source = (
            db.query(CalendarSource)
            .filter(
                CalendarSource.url == gcal_link,
                CalendarSource.category_id == category_id,
            )
            .first()
        )

        if not calendar_source:
            calendar_source = create_calendar_source(
                db_session=db,
                url=gcal_link,
                org_id=org_id,
                category_id=category_id,
                active=True,
                notes=notes,
                default_event_type=event_type,
                created_by_user_id=user.id,
            )
        else:
            # Correct org_id if the record was created under a different/missing org
            if calendar_source.org_id != org_id:
                calendar_source.org_id = org_id
            if notes is not None:
                calendar_source.notes = notes
            if event_type is not None:
                calendar_source.default_event_type = event_type
            if calendar_source.active is False:
                calendar_source.active = True

        calendar_source.last_sync_status = "pending"
        db.flush()
        calendar_source.next_due_at = next_sync(calendar_source)

        # Commit immediately so the source shows up in the UI right away
        db.commit()
        source_id = calendar_source.id

        # Scrape events in the background - uses its own DB session
        thread = threading.Thread(
            target=import_calendar,
            args=(source_id, semester, user.id),
            daemon=True,
        )
        thread.start()

        return jsonify(
            {
                "success": True,
                "message": "Calendar source added. Events are being imported in the background.",
                "calendar_source_id": source_id,
            }
        ), 201

    except Exception:
        log.exception("read_gcal_link failed")

        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/preview_gcal_link", methods=["POST"])
def preview_gcal_link():
    """What read_gcal_link would import from a link, or why it cannot. Writes nothing."""
    db = g.db
    data = request.get_json()
    gcal_link = data.get("gcal_link")
    org_id, category_id = data.get("org_id"), data.get("category_id")
    if not isinstance(gcal_link, str) or not _category_in_org(db, org_id, category_id):
        return jsonify({"error": "Missing gcal_link, org_id or category_id"}), 400
    if not _can_import(db, org_id, category_id):
        return forbidden()
    if is_secret_google_link(gcal_link):
        return jsonify({"error": SECRET_LINK_MESSAGE}), 400
    try:
        return jsonify(preview_ical_feed(gcal_link))
    except ICalFetchError as e:
        return jsonify({"error": e.message}), 400


@events_bp.route("/imports/<int:source_id>", methods=["GET"])
def get_import(source_id):
    """How the import that read_gcal_link started is going."""
    db = g.db
    source = db.get(CalendarSource, source_id)
    if not source:
        return jsonify({"error": "Import not found"}), 404
    if not can_edit_category(db, source.org_id, source.category_id):
        return forbidden()
    return jsonify(
        {
            "status": source.last_sync_status,
            "events": db.query(Event).filter_by(calendar_source_id=source_id).count(),
        }
    )


# should only be used for testing purposes
@events_bp.route("/create_recurrence_rule", methods=["POST"])
@site_admin_required
def create_recurrence_rules():
    db = g.db
    try:
        data = request.get_json()
        event_id = data.get("event_id")
        frequency = data.get("frequency")
        interval = data.get("interval")
        start_datetime = data.get("start_datetime")
        count = data.get("count", None)
        until = data.get("until", None)
        by_day = data.get("by_day", None)
        by_month_day = data.get("by_month_day", None)
        by_month = data.get("by_month", None)

        if not event_id or not start_datetime or not frequency or not interval:
            return jsonify(
                {"error": "Missing event_id or start_datetime or frequency or interval"}
            ), 400

        event = db.query(Event).filter(Event.id == event_id).first()
        if not event:
            return jsonify({"error": "Event not found"}), 404
        rule = add_recurrence_rule(
            db,
            event_id=event_id,
            frequency=frequency,
            interval=interval,
            start_datetime=start_datetime,
            count=count,
            until=until,
            by_day=by_day,
            by_month_day=by_month_day,
            by_month=by_month,
        )
        occurrence_msg = populate_event_occurrences(db, event=event, rule=rule)
        db.commit()  # Only commit if all succeeded
        return jsonify({"status": f"recurrence rules created. {occurrence_msg}"}), 201
    except Exception:
        log.exception("create_recurrence_rules failed")
        return jsonify({"error": "Internal server error"}), 500


# should only be used for testing purposes
@events_bp.route("/create_single_event_occurrence", methods=["POST"])
@site_admin_required
def create_single_event_occurrence():
    db = g.db
    try:
        data = request.get_json()
        event_id = data.get("event_id")
        org_id = data.get("org_id")
        category_id = data.get("category_id")
        title = data.get("title")
        start_datetime = data.get("start_datetime")
        end_datetime = data.get("end_datetime")
        recurrence = data.get("recurrence")
        is_all_day = data.get("is_all_day", False)
        user_edited = data.get("user_edited", None)
        description = data.get("description", None)
        location = data.get("location", None)
        source_url = data.get("source_url", None)

        if (
            not event_id
            or not org_id
            or not category_id
            or not title
            or not start_datetime
            or not end_datetime
            or not recurrence
        ):
            return jsonify({"error": "Missing required fields"}), 400

        event = db.query(Event).filter(Event.id == event_id).first()
        if not event:
            return jsonify({"error": "Event not found"}), 404
        event_tz = ZoneInfo(event.event_timezone)
        if not recurrence == "EXCEPTION":
            event_saved_at = event.last_updated_at
        else:
            event_saved_at = datetime.now(timezone.utc)

        start_dt = _parse_iso_aware(start_datetime, event_tz)
        end_dt = _parse_iso_aware(end_datetime, event_tz)
        if start_dt.tzinfo is None or end_dt.tzinfo is None:
            return jsonify({"error": "Datetime must be timezone-aware"}), 400

        event_occurrence = save_event_occurrence(
            db,
            event_id=event_id,
            org_id=org_id,
            category_id=category_id,
            title=title,
            start_datetime=start_dt,
            end_datetime=end_dt,
            recurrence=recurrence,
            event_saved_at=event_saved_at,
            is_all_day=is_all_day,
            event_timezone=event.event_timezone,
            user_edited=user_edited,
            description=description,
            location=location,
            source_url=source_url,
        )

        db.commit()  # Only commit if all succeeded
        return jsonify(
            {"status": f"event occurrence {event_occurrence.id} created."}
        ), 201
    except Exception:
        log.exception("create_single_event_occurrence failed")
        return jsonify({"error": "Internal server error"}), 500


# The SOC scraper calls this after each import, with SCRAPER_API_TOKEN.
@events_bp.route("/regenerate_occurrences_by_events", methods=["POST"])
@accepts_service_token
@site_admin_or_service_required
def regenerate_occurrences_by_events():
    db = g.db
    try:
        data = request.get_json()
        event_ids = data.get("event_ids")

        if not event_ids:
            return jsonify({"error": "Missing event_ids"}), 400

        regenerated, skipped = regenerate_event_occurrences_by_event_ids(db, event_ids)

        db.commit()

        return jsonify(
            {
                "status": "ok",
                "regenerated_events": regenerated,
                "skipped_events": skipped,
            }
        ), 201

    except Exception:
        log.exception("regenerate_occurrences_by_events failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/tags", methods=["GET"])
@public
def get_tags():
    db = g.db
    try:
        tags = get_all_tags(db)
        return jsonify([{"name": tag.name, "id": tag.id} for tag in tags]), 200
    except Exception:
        log.exception("get_tags failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/<int:event_id>/tags", methods=["GET"])
@public
def get_event_tags(event_id):
    db = g.db
    try:
        tags = get_tags_by_event(db, event_id)

        tag_names = [{"id": t.id, "name": t.name} for t in tags]

        return tag_names

    except Exception:
        log.exception("get_event_tags failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/campus", methods=["GET"])
@public
def get_campus_events():
    """
    Seven days of club and campus events for people who are not signed in, as {"start": "YYYY-MM-DD", "events": [...]}.

    The days start today, or some weeks later when the coming ones are quiet, as in a break. A day has at most CAMPUS_EVENTS_PER_DAY events.
    """
    db = g.db
    try:
        now = datetime.now(timezone.utc)
        today = now.astimezone(DEFAULT_TZ).date()
        midnight = datetime.combine(today, time(), DEFAULT_TZ)
        occurrences = (
            db.query(
                Event.id,
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.end_datetime,
                EventOccurrence.is_all_day,
                EventOccurrence.location,
                Event.event_timezone,
                Organization.id.label("org_id"),
                Organization.name.label("org"),
                Organization.type.label("org_type"),
                Organization.logo_url,
            )
            .join(Event, EventOccurrence.event_id == Event.id)
            .join(Organization, EventOccurrence.org_id == Organization.id)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .filter(
                Organization.type.in_(("CLUB", "GROUP")),
                or_(Event.calendar_source_id.is_(None), CalendarSource.active),
                EventOccurrence.end_datetime > now,
                EventOccurrence.start_datetime >= midnight,
                EventOccurrence.start_datetime
                < midnight + timedelta(weeks=CAMPUS_WEEKS_AHEAD),
            )
            .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
            .all()
        )

        days = [[] for _ in range(7 * CAMPUS_WEEKS_AHEAD)]
        for o in occurrences:
            day = days[(o.start_datetime.astimezone(DEFAULT_TZ).date() - today).days]
            if len(day) < CAMPUS_EVENTS_PER_DAY:
                day.append(o)
        weeks = [sum(days[i : i + 7], []) for i in range(0, len(days), 7)]
        shown = next((w for w in weeks if len(w) >= FULL_WEEK), max(weeks, key=len))

        response = jsonify(
            {
                "start": (today + timedelta(weeks=weeks.index(shown))).isoformat(),
                "events": [
                    {
                        "id": o.id,
                        "title": o.title,
                        "start_datetime": o.start_datetime.isoformat(),
                        "end_datetime": o.end_datetime.isoformat(),
                        "is_all_day": o.is_all_day,
                        "event_timezone": o.event_timezone,
                        "location": o.location,
                        "org_id": o.org_id,
                        "org": o.org,
                        "org_type": o.org_type,
                        "logo": o.logo_url,
                    }
                    for o in shown
                ],
            }
        )
        response.headers["Cache-Control"] = "public, max-age=600"
        return response
    except Exception:
        log.exception("get_campus_events failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/batch_delete_events_by_params", methods=["DELETE"])
def batch_delete_events_by_params():
    """
    Deletes Events AND all dependent rows:
    - EventOccurrence
    - RecurrenceRule (+ overrides, rdates, exdates)
    - EventTag
    - UserSavedEvent

    Parameters can include semester, org_id, category_id, event_type, source_url.
    Note that SOC events are identified by source_url: 'https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/completeSchedule'
    """
    db = g.db
    try:
        data = request.get_json()

        semester = data.get("semester")
        org_id = data.get("org_id")
        category_id = data.get("category_id")
        event_type = data.get("event_type")
        source_url = data.get("source_url")

        if not any([semester, org_id, category_id, event_type, source_url]):
            return jsonify({"error": "At least one filter must be provided"}), 400

        # Without an org the filter can span every org (e.g. a whole semester or every SOC event), so only site admins may run it. With one, the query below is confined to that org.
        if not is_site_admin():
            if not org_id:
                return forbidden("Only CMUCal site admins can delete across orgs")
            if category_id:
                if not can_edit_category(db, org_id, category_id):
                    return forbidden()
            elif not can_manage_org(db, org_id):
                return forbidden()

        # --------------------------------------------------
        # 1. Build event ID subquery
        # --------------------------------------------------
        event_ids = select(Event.id)

        if semester:
            event_ids = event_ids.where(Event.semester == semester)
        if org_id:
            event_ids = event_ids.where(Event.org_id == org_id)
        if category_id:
            event_ids = event_ids.where(Event.category_id == category_id)
        if event_type:
            event_ids = event_ids.where(Event.event_type == event_type)
        if source_url:
            event_ids = event_ids.where(Event.source_url == source_url)

        # Materialize once (for counts + reuse)
        event_id_list = db.execute(event_ids).scalars().all()
        if not event_id_list:
            return jsonify({"status": "no events matched"}), 200

        event_id_subq = select(Event.id).where(Event.id.in_(event_id_list))

        # --------------------------------------------------
        # 2. Delete Event-level children
        # --------------------------------------------------
        log.info("Deleting dependent rows for %d events", len(event_id_list))
        db.execute(
            delete(EventOccurrence).where(EventOccurrence.event_id.in_(event_id_subq))
        )
        db.execute(delete(EventTag).where(EventTag.event_id.in_(event_id_subq)))
        db.execute(
            delete(UserSavedEvent).where(UserSavedEvent.event_id.in_(event_id_subq))
        )
        # --------------------------------------------------
        # 3. Handle recurrence hierarchy
        # --------------------------------------------------
        rrule_ids = select(RecurrenceRule.id).where(
            RecurrenceRule.event_id.in_(event_id_subq)
        )
        db.execute(
            delete(RecurrenceExdate).where(RecurrenceExdate.rrule_id.in_(rrule_ids))
        )

        db.execute(
            delete(RecurrenceRdate).where(RecurrenceRdate.rrule_id.in_(rrule_ids))
        )

        db.execute(delete(EventOverride).where(EventOverride.rrule_id.in_(rrule_ids)))

        db.execute(
            delete(RecurrenceOverride).where(RecurrenceOverride.rrule_id.in_(rrule_ids))
        )

        db.execute(delete(RecurrenceRule).where(RecurrenceRule.id.in_(rrule_ids)))

        # --------------------------------------------------
        # 4. Delete events
        # --------------------------------------------------
        db.execute(delete(Event).where(Event.id.in_(event_id_subq)))

        db.commit()

        return jsonify(
            {
                "status": "ok",
                "deleted_events": len(event_id_list),
                "event_ids": event_id_list,
            }
        ), 200

    except Exception:
        log.exception("batch_delete_events_by_params failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/<int:event_id>", methods=["DELETE"])
def delete_event(event_id: int):
    """Delete a single event and all its dependent rows."""
    db = g.db
    try:
        event = db.query(Event).filter(Event.id == event_id).one_or_none()
        if not event:
            return jsonify({"error": "Event not found"}), 404
        if not can_edit_category(db, event.org_id, event.category_id):
            return forbidden()

        db.execute(delete(EventOccurrence).where(EventOccurrence.event_id == event_id))
        db.execute(delete(EventTag).where(EventTag.event_id == event_id))
        db.execute(delete(UserSavedEvent).where(UserSavedEvent.event_id == event_id))

        rrule_ids = select(RecurrenceRule.id).where(RecurrenceRule.event_id == event_id)
        db.execute(
            delete(RecurrenceExdate).where(RecurrenceExdate.rrule_id.in_(rrule_ids))
        )
        db.execute(
            delete(RecurrenceRdate).where(RecurrenceRdate.rrule_id.in_(rrule_ids))
        )
        db.execute(delete(EventOverride).where(EventOverride.rrule_id.in_(rrule_ids)))
        db.execute(
            delete(RecurrenceOverride).where(RecurrenceOverride.rrule_id.in_(rrule_ids))
        )
        db.execute(delete(RecurrenceRule).where(RecurrenceRule.event_id == event_id))

        db.execute(delete(Event).where(Event.id == event_id))
        db.commit()

        return jsonify({"status": "ok", "deleted_event_id": event_id}), 200

    except Exception:
        log.exception("delete_event failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/<int:event_id>", methods=["GET"])
@public
def get_specific_events(event_id):
    db = g.db
    try:
        user = current_user()

        event = get_event_by_id(db, event_id)
        if not event:
            return jsonify({"error": "Event not found"}), 404
        event_dict = event.as_dict()

        org = db.query(Organization).filter_by(id=event.org_id).first()
        event_dict["org"] = org.name
        rule = db.query(RecurrenceRule).filter_by(event_id=event_id).first()
        event_dict["recurrence_rule"] = rule and recurrence_rule_to_dict(rule)
        event_dict["org_type"] = org.type
        event_dict["user_is_admin"] = user is not None and can_edit_category(
            db, event.org_id, event.category_id
        )

        return jsonify(event_dict)

    except Exception:
        log.exception("get_specific_events failed")
        return jsonify({"error": "Internal server error"}), 500


def _find_shown_event(db, event_id) -> Event | None:
    """An event that is on the calendar: one from a calendar that was switched off is not."""
    return (
        db.query(Event)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            Event.id == event_id,
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
        )
        .one_or_none()
    )


@events_bp.route("/<int:event_id>/page", methods=["GET"])
@public
def get_event_page(event_id):
    """Everything the page of an event says, about its next date or the one on `day` (YYYY-MM-DD). For a class section, only its course: {"class_of": "15-122"}."""
    db = g.db
    day = parse_day(request.args.get("day"))
    if request.args.get("day") and not day:
        return jsonify({"error": "day must be a date"}), 400
    try:
        event = _find_shown_event(db, event_id)
        if not event:
            return jsonify({"error": "Event not found"}), 404
        if event.source_url == SOC_SOURCE_URL:
            return jsonify({"class_of": event.org.name.split(" ")[0]})
        date = find_date(event, day)
        if not date:
            return jsonify({"error": "The event is not on that day"}), 404
        user = current_user()
        can_edit = user is not None and can_edit_category(
            db, event.org_id, event.category_id
        )
        return jsonify(event_page(db, event, date, user, can_edit))
    except Exception:
        log.exception("get_event_page failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/<int:event_id>/guests", methods=["GET"])
def get_guests(event_id):
    """Who signed up for the next date of an event, or for the one on `day` (YYYY-MM-DD). Only for the people who run its host, so not for site admins."""
    db = g.db
    day = parse_day(request.args.get("day"))
    if request.args.get("day") and not day:
        return jsonify({"error": "day must be a date"}), 400
    try:
        event = _find_shown_event(db, event_id)
        if not event:
            return jsonify({"error": "Event not found"}), 404
        if not runs_category(db, event.org_id, event.category_id):
            return forbidden()
        if not event.guest_list:
            return jsonify({"error": "The event has no guest list"}), 404
        date = find_date(event, day)
        if not date:
            return jsonify({"error": "The event is not on that day"}), 404
        day = day_of(date.start_datetime, event.event_timezone)
        guests = db.query(User).filter(User.id.in_(who_goes(db, event, day)))
        return jsonify(
            {
                "day": day.isoformat(),
                "guests": sorted(
                    ({"name": name_of(user), "email": user.email} for user in guests),
                    key=lambda guest: (guest["name"].casefold(), guest["email"]),
                ),
            }
        )
    except Exception:
        log.exception("get_guests failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/<int:event_id>", methods=["PATCH"])
def update_event(event_id):
    db = g.db
    try:
        data = request.get_json()

        event_data = data.get("updated_event", None)
        tag_data = data.get("updated_tags", None)
        recurrence_data = data.get("updated_recurrence", None)

        if not event_data or not isinstance(event_data, dict):
            return jsonify({"error": "No event data provided"}), 400

        # The lock keeps someone from going while a guest list is turned on.
        event = db.query(Event).filter_by(id=event_id).with_for_update().first()
        if not event:
            return jsonify({"error": "Event not found"}), 404
        if not can_edit_category(db, event.org_id, event.category_id):
            return forbidden()

        new_category = event_data.get("category_id", event.category_id)
        if str(new_category) != str(event.category_id):
            if not _category_in_org(db, event.org_id, new_category):
                return jsonify({"error": "Category does not belong to that org"}), 400
            if not can_edit_category(db, event.org_id, new_category):
                return forbidden()

        before = event.as_dict()
        event_data = {
            key: value
            for key, value in event_data.items()
            if key in EDITABLE_EVENT_FIELDS and value != before[key]
        }
        if error := _fields_error(event_data):
            return jsonify({"error": error}), 400
        if event_data.get("guest_list"):
            if event.source_url == SOC_SOURCE_URL:
                return jsonify({"error": "A class has no guest list"}), 400
            if anyone_goes(db, event):
                return jsonify(
                    {"error": "People already go, and were not told of a guest list"}
                ), 409
        for key, value in event_data.items():
            if value is None and not Event.__table__.columns[key].nullable:
                return jsonify({"error": f"{key} cannot be null"}), 400
            try:
                if key in ("start_datetime", "end_datetime"):
                    value = ensure_aware_datetime(value)
                elif key == "event_timezone":
                    ZoneInfo(value)
            except (AttributeError, KeyError, TypeError, ValueError):
                return jsonify({"error": f"Invalid {key}"}), 400
            setattr(event, key, value)
        if event.location != before["location"]:
            event.room = None
        if error := _end_before_start_error(event.start_datetime, event.end_datetime):
            return error

        moved = before["start_datetime"] != event.start_datetime

        # update event tag
        if tag_data is not None:
            if not all(
                isinstance(t, dict) and isinstance(t.get("name"), str) for t in tag_data
            ):
                return jsonify(
                    {"error": 'updated_tags must look like [{"name": "x"}]'}
                ), 400
            desired_tags = [t["name"].strip().lower() for t in tag_data]
            if error := _tags_error(desired_tags):
                return jsonify({"error": error}), 400
            current_tags = [
                t.name.strip().lower() for t in get_tags_by_event(db, event_id)
            ]  # returns list of tag names
            for tag_name in desired_tags:
                tag = get_tag_by_name(db, tag_name)
                if not tag:
                    tag = save_tag(db, name=tag_name)  # add new tag
                if tag_name not in current_tags:
                    save_event_tag(db, event_id=event_id, tag_id=tag.id)

            # remove tags that are no longer in desired list
            for tag_name in current_tags:
                if tag_name not in desired_tags:
                    tag = get_tag_by_name(db, tag_name)
                    delete_event_tag(db, event_id=event_id, tag_id=tag.id)

        rule = db.query(RecurrenceRule).filter_by(event_id=event_id).first()
        stops_repeating = "updated_recurrence" in data and recurrence_data is None
        if rule and stops_repeating:
            # The database deletes the rule's exceptions with it.
            db.query(RecurrenceRule).filter_by(event_id=event_id).delete()
        elif rule:
            if moved and (error := _repeating_start_error(event.start_datetime)):
                return jsonify({"error": error}), 400
            move_recurrence(db, rule, before, event)
        if recurrence_data:
            if error := _recurrence_error(recurrence_data, event.start_datetime):
                return jsonify({"error": error}), 400
            rule = save_recurrence_rule(
                db,
                rule or RecurrenceRule(event_id=event_id),
                frequency=recurrence_data["frequency"],
                interval=recurrence_data.get("interval") or 1,
                start_datetime=event.start_datetime,
                count=recurrence_data.get("count"),
                until=recurrence_data.get("until"),
                by_day=recurrence_data.get("by_day"),
                by_month_day=recurrence_data.get("by_month_day"),
                by_month=recurrence_data.get("by_month"),
            )

        # An import leaves alone what a person has edited.
        event.user_edited = sorted({*(event.user_edited or []), current_user().id})
        event.last_updated_at = datetime.now(timezone.utc)
        db.flush()
        regenerate_event_occurrences_by_event_ids(db, [event_id])
        if (recurrence_data or moved) and not _has_dates(db, event_id):
            return jsonify({"error": "The event would have no dates"}), 400
        db.commit()

        event_dict = event.as_dict()
        return jsonify(event_dict), 200

    except Exception:
        log.exception("update_event failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/<int:category_id>/category", methods=["GET"])
@public
def get_event_category(category_id):
    db = g.db
    try:
        category = get_category_by_id(db, category_id)
        if not category:
            return jsonify({"error": "Category not found"}), 404
        return jsonify(category_to_dict(category))

    except Exception:
        log.exception("get_event_category failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/by_org/<int:org_id>", methods=["GET"])
@public
def get_events_by_organization(org_id: int):
    db = g.db
    # join Event -> CalendarSource to filter by CalendarSource.org_id
    events = (
        db.query(Event)
        .join(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(CalendarSource.org_id == org_id)
        .options(joinedload(Event.calendar_source))
        .all()
    )

    def event_to_dict(ev):
        return {
            "id": ev.id,
            "title": ev.title,
            "description": ev.description,
            "start_datetime": ev.start_datetime.isoformat()
            if ev.start_datetime
            else None,
            "end_datetime": ev.end_datetime.isoformat() if ev.end_datetime else None,
            "all_day": ev.is_all_day,
            "calendar_source_id": ev.calendar_source_id,
            "created_at": ev.created_at.isoformat() if ev.created_at else None,
            "updated_at": ev.last_updated_at.isoformat()
            if ev.last_updated_at
            else None,
        }

    return jsonify({"events": [event_to_dict(e) for e in events]}), 200
