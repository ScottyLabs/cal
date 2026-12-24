"""What the SASC exports share: their org, and the export of a schedule page."""

import argparse
import os
from datetime import date

from app.env import get_api_base_url
from scraper.helpers.semester import get_academic_calendar
from scraper.transforms.sasc_sessions import build_events_and_rrules, session_name

SASC_ORG = {
    "name": "SASC",
    "description": "Student Academic Success Center",
    "type": "DEPARTMENT",
}


def parse_dry_run(doc, argv=None) -> bool:
    parser = argparse.ArgumentParser(description=doc.splitlines()[0])
    parser.add_argument(
        "--dry-run", action="store_true", help="Fetch and parse only; write nothing"
    )
    args = parser.parse_args(argv)
    return args.dry_run or os.getenv("SASC_DRY_RUN", "").lower() == "true"


def upsert_sasc_org(db) -> int:
    from scraper.persistence.supabase_org_course import upsert_orgs

    return upsert_orgs(db, {"SASC": SASC_ORG})["SASC"]


def export_schedule(schedule, program, source_url, dry_run=False, today=None):
    """Export one SASC schedule page (SI or drop-in tutoring) to Supabase
    - The page's own caption names the semester, so last semester's page never
      fills the next one. Once that semester's classes are over, does nothing.
    - Updates sessions in place, so saves keep pointing at them, and deletes the
      semester's sessions that the page no longer lists.
    - Writes no session if many are missing at once, or if any is missing while
      part of the page was unreadable.
    """
    calendar = get_academic_calendar(schedule.semester)
    print(
        f"[ok] {len(schedule.sessions)} {program} sessions for {schedule.semester} "
        f"({calendar.first_day} to {calendar.last_day})"
    )
    for line in schedule.unreadable:
        print(f"   could not read: {line}")

    if dry_run:
        for s in schedule.sessions:
            print(
                f"[dry-run] {session_name(program, s)} {s.day} "
                f"{s.start_time:%H:%M}-{s.end_time:%H:%M} {s.location}: {s.description}"
            )
        print("[dry-run] nothing was written")
        return
    if calendar.last_day < (today or date.today()):
        print(f"[ok] {schedule.semester} classes are over; nothing was written")
        return
    if not schedule.sessions:
        raise RuntimeError(f"Scraped 0 {program} sessions; refusing to continue")

    # Imported here so a dry run needs no Supabase credentials or client.
    from scraper.persistence.api_occurrences import regenerate_occurrences
    from scraper.persistence.supabase_agent_run import insert_agent_run
    from scraper.persistence.supabase_categories import ensure_category
    from scraper.persistence.supabase_events import sync_semester_events
    from scraper.persistence.supabase_recurrence import replace_recurrence_rules
    from scraper.persistence.supabase_writer import get_supabase

    api_base_url = get_api_base_url()
    db = get_supabase()

    agent_run_id = insert_agent_run(db, agent_version="sasc_v1")
    print(f"[ok] agent run {agent_run_id}")

    org_id = upsert_sasc_org(db)
    names = sorted({session_name(program, s) for s in schedule.sessions})
    category_id_by_name = {
        name: ensure_category(db, [org_id], name)[org_id] for name in names
    }
    events, rrules = build_events_and_rrules(
        schedule,
        program,
        source_url,
        calendar,
        org_id,
        category_id_by_name,
        agent_run_id,
    )
    event_id_by_identity = sync_semester_events(
        db,
        events,
        schedule.semester,
        source_url,
        max_deleted=0 if schedule.unreadable else max(3, len(events) // 5),
    )
    replace_recurrence_rules(db, rrules, event_id_by_identity)

    event_ids = sorted(set(event_id_by_identity.values()))
    failed = regenerate_occurrences(api_base_url, event_ids)
    if failed:
        raise RuntimeError(
            f"Occurrence regeneration failed for {len(failed)} of "
            f"{len(event_ids)} events. Events and rules are saved; rerun to retry."
        )
    if schedule.unreadable:
        raise RuntimeError(
            f"{len(events)} {program} sessions are saved, but part of the page "
            f"could not be read: {'; '.join(schedule.unreadable)}"
        )
