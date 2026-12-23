# scraper/scripts/export_soc.py
"""Scrape the CMU Schedule of Classes into Supabase.

    python -m scraper.scripts.export_soc [--semester Fall_26] [--dry-run]

The semester defaults to SOC_SEMESTER, else the one in session. SOC_DRY_RUN=true
is the same as --dry-run, which parses and builds rows but writes nothing.
"""

import argparse
import logging
import os
import sys
import traceback
from collections import Counter

from app.env import get_api_base_url, load_env

ENV = load_env()

from scraper.helpers.semester import infer_semester_label  # noqa: E402
from scraper.monitors.academic import ScheduleOfClassesScraper  # noqa: E402
from scraper.transforms.soc_events import (  # noqa: E402
    SOC_SOURCE_URL,
    build_events_and_rrules,
    orgs_by_category,
)
from scraper.transforms.soc_org_course import build_orgs_and_courses  # noqa: E402

logger = logging.getLogger(__name__)


def export_soc_safe():
    try:
        logger.info("🚀 SOC export started")
        export_soc()
        logger.info("[ok] SOC export finished successfully")
    except Exception:
        logger.error("export_soc failed")
        logger.error(traceback.format_exc())


def scrape(semester_label: str):
    scraper = ScheduleOfClassesScraper(None, semester_label=semester_label)
    resources = scraper.scrape_data_only()
    if not resources:
        raise RuntimeError(
            f"Scraped 0 sessions for {semester_label}; refusing to continue"
        )
    print(f"[ok] {len(resources)} sessions for {semester_label}")
    return resources


def export_soc(semester_label=None, dry_run=False):
    """Scrape the Schedule of Classes and export to Supabase
    - Note that nothing rolls back automatically.
    - The system is designed to heal itself on rerun, and does not rely on rollback
    - Other semesters are not touched. In this one, events are matched to the
      stored ones and updated in place, and sections that left the Schedule of
      Classes are deleted.
    """
    semester_label = (
        semester_label or os.getenv("SOC_SEMESTER") or infer_semester_label()
    )
    resources = scrape(semester_label)

    if dry_run:
        dry_run_report(resources)
        return

    # Imported here so a dry run needs no Supabase credentials or client.
    from scraper.persistence.api_occurrences import regenerate_occurrences
    from scraper.persistence.supabase_agent_run import insert_agent_run
    from scraper.persistence.supabase_categories import ensure_category
    from scraper.persistence.supabase_events import sync_semester_events
    from scraper.persistence.supabase_org_course import (
        upsert_course_orgs,
        upsert_courses,
    )
    from scraper.persistence.supabase_recurrence import replace_recurrence_rules
    from scraper.persistence.supabase_writer import get_supabase

    api_base_url = get_api_base_url()
    db = get_supabase()

    # agent run
    agent_run_id = insert_agent_run(db, agent_version="soc_v1")
    logger.info(f"Created agent run with ID {agent_run_id}")

    # orgs + courses
    orgs, courses = build_orgs_and_courses(resources)
    org_id_by_key = upsert_course_orgs(db, orgs)
    upsert_courses(db, courses, org_id_by_key)
    print(f"[ok] {len(orgs)} orgs and {len(courses)} courses")

    # categories
    category_ids = {
        name: ensure_category(db, org_ids, name)
        for name, org_ids in orgs_by_category(resources, org_id_by_key).items()
    }
    print(f"[ok] {sum(map(len, category_ids.values()))} categories")

    # events + recurrence rules
    events, rrules = build_events_and_rrules(
        resources, org_id_by_key, category_ids, agent_run_id
    )
    event_id_by_identity = sync_semester_events(
        db, events, semester_label, SOC_SOURCE_URL
    )
    replace_recurrence_rules(db, rrules, event_id_by_identity)
    print(f"[ok] {len(events)} events and {len(rrules)} recurrence rules")

    affected_event_ids = sorted(set(event_id_by_identity.values()))
    failed = regenerate_occurrences(api_base_url, affected_event_ids)
    if failed:
        raise RuntimeError(
            f"Occurrence regeneration failed for {len(failed)} of "
            f"{len(affected_event_ids)} events. Events and rules are saved; "
            "rerun to retry."
        )


def dry_run_report(resources):
    orgs, courses = build_orgs_and_courses(resources)
    fake_org_ids = {key: n for n, key in enumerate(orgs)}
    fake_category_ids = {
        name: dict.fromkeys(org_ids, name)
        for name, org_ids in orgs_by_category(resources, fake_org_ids).items()
    }
    events, rrules = build_events_and_rrules(
        resources, fake_org_ids, fake_category_ids, agent_run_id=None
    )
    identities = [e["_identity"] for e in events]
    duplicates = len(identities) - len(set(identities))

    print("[dry-run] nothing was written")
    print(f"[dry-run] {len(orgs)} orgs, {len(courses)} courses")
    print(f"[dry-run] {len(events)} events, {len(rrules)} recurrence rules")
    print(f"[dry-run] by category: {dict(Counter(e['category_id'] for e in events))}")
    dates = Counter((r["start_datetime"].date(), r["until"].date()) for r in rrules)
    for (first, last), count in sorted(dates.items()):
        print(f"[dry-run] {first} to {last}: {count} events")
    print(f"[dry-run] duplicate event identities: {duplicates}")
    if duplicates:
        raise RuntimeError("Duplicate event identities would break the upsert")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--semester",
        help="Label like Fall_26 or Spring_27. Default: SOC_SEMESTER, else inferred from today",
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="Fetch and parse only; write nothing"
    )
    args = parser.parse_args(argv)
    dry_run = args.dry_run or os.getenv("SOC_DRY_RUN", "").lower() == "true"
    export_soc(args.semester, dry_run=dry_run)


if __name__ == "__main__":
    sys.exit(main())
