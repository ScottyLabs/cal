"""Reads the groups and events of TartanConnect again every day."""

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select

from app.models.models import AgentRun
from app.services.db import get_session
from scraper.monitors.career_club.tartanconnect import fetch_groups_page, parse_groups
from scraper.scripts.export_tartanconnect import AGENT_VERSION, import_events, scrape
from scraper.scripts.export_tartanconnect_groups import import_groups

log = logging.getLogger(__name__)

EVERY = timedelta(days=1)
RETRY = timedelta(hours=1)
# Any number, the same in every worker.
LOCK = 842027

_not_before = datetime.min.replace(tzinfo=timezone.utc)


def import_campus_if_due() -> None:
    """Does nothing until someone has run the import once, and looked at what it changes."""
    global _not_before
    now = datetime.now(timezone.utc)
    if now < _not_before:
        return
    db = get_session()
    try:
        # Held until the end of the transaction, so that one worker imports.
        if not db.scalar(select(func.pg_try_advisory_xact_lock(LOCK))):
            return
        last = db.scalar(
            select(func.max(AgentRun.created_at)).where(
                AgentRun.agent_version == AGENT_VERSION
            )
        )
        if last is None or now - last < EVERY:
            return
        _not_before = now + RETRY
        groups = parse_groups(fetch_groups_page())
        if not groups:
            raise RuntimeError("Found 0 TartanConnect groups")
        resources = scrape()
        import_groups(db, groups)
        import_events(db, resources)
        db.commit()
        log.info("Imported %s groups and %s events", len(groups), len(resources))
    finally:
        db.close()
