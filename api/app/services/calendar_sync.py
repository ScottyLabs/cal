"""Reads linked club calendars: when a manager asks, and by itself every few hours. TartanConnect is read by itself too."""

import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_

from app.errors.ical import ICalFetchError
from app.models.models import CalendarSource
from app.services.campus_import import import_campus_if_due
from app.services.db import get_session
from app.services.ical import import_ical_feed_using_helpers

log = logging.getLogger(__name__)

SECONDS_BETWEEN_CHECKS = 600


def next_sync(source: CalendarSource) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=source.fetch_interval_seconds)


def import_calendar(source_id: int, semester=None, user_id=None) -> None:
    """Copies the events of a linked calendar, and records on the link how that went."""
    db = get_session()
    try:
        source = db.get(CalendarSource, source_id)
        if not source:
            return  # Deleted in the meantime.
        source.last_sync_status = "syncing"
        db.commit()

        error = None
        try:
            result = import_ical_feed_using_helpers(
                db_session=db,
                ical_text_or_url=source.url,
                org_id=source.org_id,
                category_id=source.category_id,
                semester=semester,
                default_event_type=source.default_event_type,
                user_id=user_id or source.created_by_user_id,
                source_url=source.url,
                calendar_source_id=source_id,
                delete_missing_uids=True,
            )
            if not result["success"]:
                error = result["message"]
        except ICalFetchError as e:
            error = e.message
        if error:
            db.rollback()
            source.last_sync_status = "error"
            source.last_error = error
        else:
            source.last_sync_status = "ok"
            source.last_error = None
            source.last_fetched_at = datetime.now(timezone.utc)
        db.commit()
    except Exception:
        log.exception("Import failed for calendar source %s", source_id)
        db.rollback()
        db.query(CalendarSource).filter_by(id=source_id).update(
            {"last_sync_status": "error", "last_error": None}
        )
        db.commit()
    finally:
        db.close()


def claim_due_calendar() -> int | None:
    """The id of a calendar whose turn it is. Moving its next turn first keeps the other workers off it."""
    db = get_session()
    try:
        source = (
            db.query(CalendarSource)
            .filter(
                CalendarSource.active,
                or_(
                    CalendarSource.next_due_at.is_(None),
                    CalendarSource.next_due_at <= datetime.now(timezone.utc),
                ),
            )
            .order_by(CalendarSource.next_due_at.nulls_first(), CalendarSource.id)
            .with_for_update(skip_locked=True)
            .first()
        )
        if not source:
            return None
        source.next_due_at = next_sync(source)
        db.commit()
        return source.id
    finally:
        db.close()


def sync_due_calendars() -> None:
    while (source_id := claim_due_calendar()) is not None:
        import_calendar(source_id)


def _keep_syncing() -> None:
    while True:
        for sync in (sync_due_calendars, import_campus_if_due):
            try:
                sync()
            except Exception:
                log.exception("%s failed", sync.__name__)
        time.sleep(SECONDS_BETWEEN_CHECKS)


def start_syncing() -> None:
    threading.Thread(target=_keep_syncing, name="calendar-sync", daemon=True).start()
