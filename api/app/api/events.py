import logging
import threading
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from flask import Blueprint, g, jsonify, request
from sqlalchemy import Date, cast, delete, or_, select
from sqlalchemy.orm import joinedload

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
    save_recurrence_rule,
)
from app.models.tag import get_all_tags, get_tag_by_name, save_tag
from app.services.db import get_session
from app.services.ical import (
    import_ical_feed_using_helpers,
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
from app.utils.date import _parse_iso_aware, ensure_aware_datetime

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
    except Exception:
        log.exception("Background iCal import failed for calendar source %s", source_id)
        try:
            cs = db.query(CalendarSource).filter(CalendarSource.id == source_id).first()
            if cs:
                cs.last_sync_status = "error"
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
            event_type=event_type,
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
    term = request.args.get("term", "").lower()
    tag_ids_raw = request.args.get("tags")
    tag_ids = tag_ids_raw.split(",") if tag_ids_raw else []
    date = request.args.get("date")
    event_type = request.args.get("event_type")
    db = g.db
    try:
        user = current_user()

        # only select some columns to save loading cost
        events = db.query(
            Event.id,
            Event.title,
            Event.start_datetime,
            Event.end_datetime,
            Event.location,
            Event.org_id,
            Event.category_id,
            Event.event_timezone,
            Event.event_type,
        ).join(Event.org)

        # if search term is applied, filter results
        if term:
            term_pattern = f"%{term}%"
            events = events.filter(
                or_(
                    Event.title.ilike(term_pattern),
                    Event.description.ilike(term_pattern),
                    Organization.name.ilike(term_pattern),
                )
            )

        # if tags are applied, filter results
        if len(tag_ids) > 0:
            events = (
                events.join(EventTag)
                .filter(EventTag.tag_id.in_(tag_ids))
                .group_by(Event.id)
            )

        # if date is applied, filter results
        if date:
            events = events.filter(cast(Event.start_datetime, Date) == date)

        # if event_type is applied, filter results
        if event_type:
            events = events.filter(Event.event_type == event_type)

        # sort by start_datetime ascending
        events = events.order_by(Event.start_datetime.asc())

        # check for saved events
        if user:
            added_ids = (
                db.query(UserSavedEvent.event_id).filter_by(user_id=user.id).all()
            )
            added_ids = set(row[0] for row in added_ids)
        else:
            added_ids = set()

        return [
            {
                "id": e[0],
                "title": e[1],
                "start_datetime": e[2],
                "end_datetime": e[3],
                "location": e[4],
                "org_id": e[5],
                "category_id": e[6],
                "user_saved": e[0] in added_ids,
                "event_timezone": e[7],
                "event_type": e[8],
            }
            for e in events
        ]

    except Exception:
        log.exception("get_all_events failed")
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
        if event.end_datetime < event.start_datetime:
            return jsonify({"error": "end_datetime is before start_datetime"}), 400

        # update event tag
        if tag_data:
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
        if rule:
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
        if (
            rescheduled
            and not db.query(EventOccurrence.id).filter_by(event_id=event_id).first()
        ):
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


@events_bp.route("/user_saved_event_occurrences", methods=["GET"])
def get_all_saved_events_occurrences():
    db = g.db
    try:
        user = current_user()

        event_occurrences = (
            db.query(
                EventOccurrence.id,
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.end_datetime,
                Event.id,
            )
            .join(Event, EventOccurrence.event_id == Event.id)
            .join(UserSavedEvent, UserSavedEvent.event_id == Event.id)
            .filter(UserSavedEvent.user_id == user.id)
            .all()
        )

        return [
            {
                "id": e[0],
                "title": e[1],
                "start": e[2].isoformat(),
                "end": e[3].isoformat(),
                "event_id": e[4],
            }
            for e in event_occurrences
        ]

    except Exception:
        log.exception("get_all_saved_events_occurrences failed")
        return jsonify({"error": "Internal server error"}), 500


@events_bp.route("/user_saved_events", methods=["POST"])
def user_save_event():
    db = g.db
    try:
        data = request.get_json()
        user = current_user()

        new_entry = UserSavedEvent(
            user_id=user.id,
            event_id=data["event_id"],
            google_event_id=data["google_event_id"],
            saved_at=datetime.now(timezone.utc),
        )
        db.add(new_entry)
        db.commit()
        return jsonify({"message": "Event added to user's saved events."}), 200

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
