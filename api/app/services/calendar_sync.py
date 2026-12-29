"""Reads linked club calendars: when a manager asks, and by itself every few hours."""

import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.errors.ical import Doubtful, ICalFetchError
from app.models.models import CalendarSource, Event, Organization
from app.services import course_page, ical
from app.services.db import get_session
from app.services.ical import Feed

log = logging.getLogger(__name__)

SECONDS_BETWEEN_CHECKS = 600


def next_sync(source: CalendarSource) -> datetime:
    return datetime.now(timezone.utc) + timedelta(seconds=source.fetch_interval_seconds)


def read_link(
    url: str,
    org: Organization,
    known: dict | None = None,
    is_checked: bool = True,
) -> tuple[Feed, dict | None]:
    """The events behind a link, or an ICalFetchError. For a course it can be a web page. `known` is what the last time gave for that."""
    page = ical.fetch(url)
    if "text/html" not in page.content_type:
        return ical.read(page.text), None
    if org.type != "COURSE":
        raise ICalFetchError("This link opens a web page, not a calendar.")
    return course_page.read(page.text, known, is_checked)


def _term_of(db: Session, source_id: int) -> dict[str, str]:
    """The semester that the stored office hours of a page are of."""
    uids = select(Event.ical_uid).where(Event.calendar_source_id == source_id)
    for uid in db.scalars(uids.order_by(Event.start_datetime.desc())):
        if term := ical.term_of(uid):
            return {"term": term}
    return {}


# That a calendar had lost most of its events when it was last read.
DOUBTED = {"doubted": True}


def import_calendar(source_id: int, is_asked: bool = False) -> None:
    """Copies the events of a linked calendar, and records on the link how that went. A site can answer with an empty calendar for once, so most of its events are only gone when it says so twice, or when a person asked for it (`is_asked`)."""
    db = get_session()
    try:
        source = db.get(CalendarSource, source_id)
        if not source:
            return  # Deleted in the meantime.
        source.last_sync_status = "syncing"
        org = db.get_one(Organization, source.org_id)
        # No transaction stays open while the other site answers.
        db.commit()

        error = None
        try:
            was_doubted = source.page == DOUBTED
            known = None if was_doubted else source.page
            if known and "term" not in known:
                # Read before that was kept.
                known = known | _term_of(db, source_id)
                db.commit()
            is_checked = source.created_by_user_id is not None
            feed, page = read_link(source.url, org, known, is_checked)
            # Another import of it can have saved the same events meanwhile.
            db.refresh(source, with_for_update=True)
            if not page and not is_asked and not was_doubted:
                if ical.lacks_most(db, source, feed):
                    raise Doubtful("events in this calendar", DOUBTED)
            source.page = page
            ical.save(db, source, feed)
            source.last_sync_status = "ok"
            source.last_fetched_at = datetime.now(timezone.utc)
        except ICalFetchError as reason:
            error = reason.message
            source.last_sync_status = "error"
            if isinstance(reason, Doubtful):
                source.page = reason.page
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
