"""Reads linked club calendars: when a manager asks, and by itself every few hours."""

import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_

from app.errors.ical import ICalFetchError
from app.models.models import CalendarSource
from app.services import ical
from app.services.db import get_session

log = logging.getLogger(__name__)

SECONDS_BETWEEN_CHECKS = 600


def next_sync(source: CalendarSource) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=source.fetch_interval_seconds)


def import_calendar(source_id: int) -> None:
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
            ical.save(db, source, ical.read(ical.fetch(source.url)))
            source.last_sync_status = "ok"
            source.last_fetched_at = datetime.now(timezone.utc)
        except ICalFetchError as reason:
            error = reason.message
            source.last_sync_status = "error"
        source.last_error = error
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
        try:
            sync_due_calendars()
        except Exception:
            log.exception("Could not sync the calendars")
        time.sleep(SECONDS_BETWEEN_CHECKS)


def start_syncing() -> None:
    threading.Thread(target=_keep_syncing, name="calendar-sync", daemon=True).start()
