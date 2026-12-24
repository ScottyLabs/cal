import logging
import threading
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, g, jsonify, request
from sqlalchemy import Date, cast, delete, false, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import joinedload

from app.api.schedule import event_occurrence_to_dict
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
from app.models.event_tag import delete_event_tag, get_tags_by_event, save_event_tag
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
    UserSavedEvent,
)
from app.models.recurrence_rule import (
    add_recurrence_rule,
    move_recurrence,
    recurrence_rule_to_dict,
    save_recurrence_rule,
)
from app.models.schedule_sections import SOC_SOURCE_URL
from app.models.tag import get_all_tags, get_tag_by_name, save_tag
from app.services.db import get_session
from app.services.ical import (
    SECRET_LINK_MESSAGE,
    import_ical_feed_using_helpers,
    is_secret_google_link,
    preview_ical_feed,
)
from app.utils.auth import (
    accepts_service_token,
    can_edit_category,
    can_manage_org,
    current_user,
    forbidden,
    is_site_admin,
    public,
    site_admin_or_service_required,
    site_admin_required,
)
from app.utils.date import DEFAULT_TZ, _parse_iso_aware, ensure_aware_datetime

log = logging.getLogger(__name__)

events_bp = Blueprint("events", __name__)

# Columns a PATCH may never rewrite. The update modal echoes id and org_id back unchanged, so they are skipped rather than rejected.
IMMUTABLE_EVENT_FIELDS = {
    "id",
    "org_id",
    "calendar_source_id",
    "created_at",
    "last_updated_at",
    "user_edited",
}

CAMPUS_WEEKS_AHEAD = 6
FULL_WEEK = 10
CAMPUS_EVENTS_PER_DAY = 6


def event_mentions(term: str):
    """For queries that join Event and Organization."""
    return or_(
        column.icontains(term, autoescape=True)
        for column in (
            Event.title,
            Event.location,
            Event.description,
            Organization.name,
        )
    )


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
    """Clubs post club events; courses and departments post academic ones."""
    org = db.get(Organization, int(org_id))
    return "CLUB" if org.type == "CLUB" else "ACADEMIC"


def _end_before_start_error(start, end):
    if end < start:
        return jsonify({"error": "end_datetime is before start_datetime"}), 400


def _has_dates(db, event_id) -> bool:
    return db.query(EventOccurrence.id).filter_by(event_id=event_id).first() is not None


def _import_ical_background(
    source_id, gcal_link, org_id, category_id, semester, event_type, user_id
):
    """Run iCal import in a background thread with its own DB session."""
    db = get_session()
    try:
        cs = db.query(CalendarSource).filter(CalendarSource.id == source_id).first()
        if not cs:
            # Source was deleted between the main-thread commit and this thread starting
            return

        cs.last_sync_status = "syncing"
        db.commit()

        ics_message = import_ical_feed_using_helpers(
            db_session=db,
            ical_text_or_url=gcal_link,
            org_id=org_id,
            category_id=category_id,
            semester=semester,
            default_event_type=event_type,
            user_id=user_id,
            source_url=gcal_link,
            calendar_source_id=source_id,
            delete_missing_uids=True,
        )

        cs = db.query(CalendarSource).filter(CalendarSource.id == source_id).first()
        if cs:
            if ics_message.get("success") is False:
                cs.last_sync_status = "error"
                cs.last_error = ics_message.get("message", "Unknown error")
            else:
                cs.last_sync_status = "ok"
                cs.last_fetched_at = datetime.now(timezone.utc)
            db.commit()
    except Exception as error:
        log.exception("Background iCal import failed for calendar source %s", source_id)
        db.rollback()
        try:
            db.rollback()
            cs = db.query(CalendarSource).filter(CalendarSource.id == source_id).first()
            if cs:
                cs.last_sync_status = "error"
                cs.last_error = (
                    error.message if isinstance(error, ICalFetchError) else None
                )
                db.commit()
        except Exception:
            pass
    finally:
        db.close()


@events_bp.route("/create_event", methods=["POST"])
def create_event_record():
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
        user_edited = data.get("user_edited", [])
        org_id = data.get("org_id")
        category_id = data.get("category_id")
        event_tags = data.get("event_tags", None)
        recurrence = data.get("recurrence", None)

        if not org_id or not category_id:
            return jsonify({"error": "Missing org_id or category_id"}), 400
        if not _category_in_org(db, org_id, category_id):
            return jsonify({"error": "Category does not belong to that org"}), 400
        if not can_edit_category(db, org_id, category_id):
            return forbidden()

        if (
            not title
            or not start_datetime
            or not end_datetime
            or not recurrence
            or not event_timezone
        ):
            return jsonify(
                {
                    "error": "Missing required fields: title, start_datetime, end_datetime, recurrence, event_timezone"
                }
            ), 400

        try:
            start_datetime = ensure_aware_datetime(start_datetime)
            end_datetime = ensure_aware_datetime(end_datetime)
        except (AttributeError, TypeError, ValueError):
            return jsonify({"error": "Invalid start_datetime or end_datetime"}), 400
        if error := _end_before_start_error(start_datetime, end_datetime):
            return error

        user_edited.append(current_user().id)

        # Assuming you have a function to create an event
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
            rule = add_recurrence_rule(
                db,
                event_id=event.id,
                frequency=recurrence_data.get("frequency"),
                interval=recurrence_data.get("interval"),
                start_datetime=recurrence_data.get("start_datetime"),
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
        if not can_edit_category(db, org_id, category_id):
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

        # Commit immediately so the source shows up in the UI right away
        db.commit()
        source_id = calendar_source.id

        # Scrape events in the background - uses its own DB session
        thread = threading.Thread(
            target=_import_ical_background,
            args=(
                source_id,
                gcal_link,
                org_id,
                category_id,
                semester,
                event_type,
                user.id,
            ),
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
    if not can_edit_category(db, org_id, category_id):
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


# Event browsing is public; a signed-in caller also gets their saved flags.
@events_bp.route("/", methods=["GET"])
@public
def get_all_events():
    """
    One page of events, soonest first, as {"events": [...], "total": n}.

    start_datetime and end_datetime are those of one occurrence: the next one, or the first that is not over between `start_date` and `end_date` (YYYY-MM-DD, inclusive, in the event's timezone).
    Unless the dates are a single day, same-titled events of an org are one row, because TartanConnect posts a weekly meeting as a separate event per week; `dates` counts them.
    Class sections outnumber everything else, so they need a `term`, where they come last, or an `event_type`.
    """
    term = request.args.get("term", "").strip()
    event_type = request.args.get("event_type")
    tags = request.args.get("tags")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")
    try:
        tag_ids = [int(tag) for tag in tags.split(",")] if tags else []
    except ValueError:
        return jsonify({"error": "tags must be comma-separated integers"}), 400
    try:
        start_date = date.fromisoformat(start_date) if start_date else None
        end_date = date.fromisoformat(end_date) if end_date else None
    except ValueError:
        return jsonify({"error": "start_date and end_date must be YYYY-MM-DD"}), 400
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 20))
    except ValueError:
        return jsonify({"error": "page and limit must be integers"}), 400
    if page < 1 or not 1 <= limit <= 100:
        return jsonify({"error": "page starts at 1 and limit is 1 to 100"}), 400

    db = g.db
    try:
        user = current_user()
        now = datetime.now(timezone.utc)
        local_start = func.timezone(
            Event.event_timezone, EventOccurrence.start_datetime
        )
        local_end = func.timezone(Event.event_timezone, EventOccurrence.end_datetime)
        ongoing = cast(local_start, Date) < start_date if start_date else false()
        is_class = Event.source_url.is_not_distinct_from(SOC_SOURCE_URL)
        repeats_of = (
            [EventOccurrence.event_id]
            if start_date and start_date == end_date
            else [EventOccurrence.org_id, EventOccurrence.title]
        )
        occurrences = (
            db.query(
                Event.id,
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.end_datetime,
                EventOccurrence.is_all_day,
                EventOccurrence.location,
                EventOccurrence.source_url,
                Event.event_timezone,
                Event.event_type,
                Event.org_id,
                Organization.name.label("org"),
                Organization.type.label("org_type"),
                Event.category_id,
                is_class.label("is_class"),
                ongoing.label("ongoing"),
                func.row_number()
                .over(
                    partition_by=repeats_of,
                    order_by=[EventOccurrence.start_datetime, EventOccurrence.id],
                )
                .label("nth"),
                func.count().over(partition_by=repeats_of).label("dates"),
            )
            .join(Event, EventOccurrence.event_id == Event.id)
            .join(Organization, Event.org_id == Organization.id)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .filter(or_(Event.calendar_source_id.is_(None), CalendarSource.active))
        )

        if start_date or end_date:
            occurrences = occurrences.filter(EventOccurrence.end_datetime > now)
        else:
            occurrences = occurrences.filter(EventOccurrence.start_datetime >= now)
        if start_date:
            occurrences = occurrences.filter(or_(~ongoing, local_end > start_date))
        if end_date:
            occurrences = occurrences.filter(cast(local_start, Date) <= end_date)

        if term:
            occurrences = occurrences.filter(event_mentions(term))
        if event_type:
            occurrences = occurrences.filter(Event.event_type == event_type)
        elif not term:
            occurrences = occurrences.filter(~is_class)
        if tag_ids:
            occurrences = occurrences.filter(
                Event.id.in_(
                    select(EventTag.event_id).where(EventTag.tag_id.in_(tag_ids))
                )
            )

        found = occurrences.subquery()
        events = db.query(found).filter(found.c.nth == 1)
        # Merch sales run for months: in a date range they follow what starts in it.
        order = [found.c.ongoing, found.c.start_datetime, found.c.id]
        if term:
            order.insert(0, found.c.is_class)
        rows = events.order_by(*order).offset((page - 1) * limit).limit(limit).all()

        saved_ids = set()
        if user:
            saved_ids = set(
                db.scalars(
                    select(UserSavedEvent.event_id).where(
                        UserSavedEvent.user_id == user.id,
                        UserSavedEvent.event_id.in_([e.id for e in rows]),
                    )
                )
            )

        return jsonify(
            {
                "events": [
                    {
                        "id": e.id,
                        "title": e.title,
                        "start_datetime": e.start_datetime.isoformat(),
                        "end_datetime": e.end_datetime.isoformat(),
                        "is_all_day": e.is_all_day,
                        "event_timezone": e.event_timezone,
                        "location": e.location,
                        "org_id": e.org_id,
                        "org": e.org,
                        "org_type": e.org_type,
                        "category_id": e.category_id,
                        "event_type": e.event_type,
                        "source_url": e.source_url,
                        "dates": e.dates,
                        "user_saved": e.id in saved_ids,
                    }
                    for e in rows
                ],
                "total": events.count(),
            }
        )

    except Exception:
        log.exception("get_all_events failed")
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
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.end_datetime,
                EventOccurrence.is_all_day,
                EventOccurrence.location,
                EventOccurrence.org_id,
                Event.event_timezone,
                Organization.name.label("org"),
            )
            .join(Event, EventOccurrence.event_id == Event.id)
            .join(Organization, EventOccurrence.org_id == Organization.id)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .filter(
                Organization.type == "CLUB",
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
                        "title": o.title,
                        "start_datetime": o.start_datetime.isoformat(),
                        "end_datetime": o.end_datetime.isoformat(),
                        "is_all_day": o.is_all_day,
                        "event_timezone": o.event_timezone,
                        "location": o.location,
                        "org_id": o.org_id,
                        "org": o.org,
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

        # check if saved
        if user:
            saved = (
                db.query(UserSavedEvent.event_id)
                .filter_by(user_id=user.id, event_id=event_id)
                .first()
            )
            event_dict["user_saved"] = saved is not None
        else:
            event_dict["user_saved"] = False

        return jsonify(event_dict)

    except Exception:
        log.exception("get_specific_events failed")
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

        # update the event itself
        event = db.query(Event).filter_by(id=event_id).first()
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
        for key, value in event_data.items():
            column = Event.__table__.columns.get(key)
            if column is None or key in IMMUTABLE_EVENT_FIELDS:
                continue
            if value is None and not column.nullable:
                return jsonify({"error": f"{key} cannot be null"}), 400
            try:
                if key in ("start_datetime", "end_datetime"):
                    value = ensure_aware_datetime(value)
                elif key == "event_timezone":
                    ZoneInfo(value)
            except (AttributeError, KeyError, TypeError, ValueError):
                return jsonify({"error": f"Invalid {key}"}), 400
            setattr(event, key, value)
        if error := _end_before_start_error(event.start_datetime, event.end_datetime):
            return error

        # update event tag
        if tag_data is not None:
            if not all(
                isinstance(t, dict) and isinstance(t.get("name"), str) for t in tag_data
            ):
                return jsonify(
                    {"error": 'updated_tags must look like [{"name": "x"}]'}
                ), 400
            desired_tags = [t["name"].strip().lower() for t in tag_data]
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
            move_recurrence(db, rule, before, event)
        if recurrence_data:
            if recurrence_data.get("frequency") not in FrequencyType.__members__:
                return jsonify({"error": "Invalid updated_recurrence.frequency"}), 400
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

        event.last_updated_at = datetime.now(timezone.utc)
        db.flush()
        regenerate_event_occurrences_by_event_ids(db, [event_id])
        rescheduled = (
            recurrence_data or before["start_datetime"] != event.start_datetime
        )
        if rescheduled and not _has_dates(db, event_id):
            return jsonify({"error": "The event would have no dates"}), 400
        db.commit()

        event_dict = event.as_dict()
        return jsonify(event_dict), 200

    except Exception:
        log.exception("update_event failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/user_saved_events", methods=["GET"])
def get_all_saved_events():
    db = g.db
    try:
        user = current_user()

        # only columns required for calendar view
        events = (
            db.query(Event.id, Event.title, Event.start_datetime, Event.end_datetime)
            .join(UserSavedEvent)
            .filter(UserSavedEvent.user_id == user.id)
            .all()
        )

        return jsonify([e[0] for e in events])

    except Exception:
        log.exception("get_all_saved_events failed")
        return jsonify({"error": "Internal server error"}), 500


def _saved_occurrences(db, user_id, event_id=None):
    """Every occurrence of the events a user saved, or of one of them, in the shape /schedule/ uses."""
    query = (
        db.query(EventOccurrence)
        .join(UserSavedEvent, UserSavedEvent.event_id == EventOccurrence.event_id)
        .filter(UserSavedEvent.user_id == user_id)
        .options(joinedload(EventOccurrence.org), joinedload(EventOccurrence.event))
    )
    if event_id is not None:
        query = query.filter(EventOccurrence.event_id == event_id)
    return [
        {
            **event_occurrence_to_dict(occurrence),
            "org": occurrence.org.name,
        }
        for occurrence in query
    ]


@events_bp.route("/user_saved_event_occurrences", methods=["GET"])
def get_all_saved_events_occurrences():
    db = g.db
    try:
        return jsonify(_saved_occurrences(db, current_user().id))

    except Exception:
        log.exception("get_all_saved_events_occurrences failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/user_saved_events", methods=["POST"])
def user_save_event():
    db = g.db
    try:
        event_id = request.get_json().get("event_id")
        if not isinstance(event_id, int):
            return jsonify({"error": "event_id must be an integer"}), 400
        if not get_event_by_id(db, event_id):
            return jsonify({"error": "Event not found"}), 404

        user_id = current_user().id
        db.execute(
            insert(UserSavedEvent)
            .values(user_id=user_id, event_id=event_id)
            .on_conflict_do_nothing()
        )
        db.commit()
        return jsonify(
            {
                "message": "Event added to user's saved events.",
                "occurrences": _saved_occurrences(db, user_id, event_id),
            }
        ), 200

    except Exception:
        log.exception("user_save_event failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/user_saved_events/<int:event_id>", methods=["DELETE"])
def user_unsave_event(event_id):
    db = g.db
    try:
        user_id = current_user().id
        entry = (
            db.query(UserSavedEvent)
            .filter_by(user_id=user_id, event_id=event_id)
            .first()
        )

        if entry:
            db.delete(entry)
            db.commit()
        return jsonify({"message": "Event removed from user's saved events."}), 200

    except Exception:
        log.exception("user_unsave_event failed")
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
