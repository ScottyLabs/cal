# scraper/scripts/export_tartanconnect.py
"""Import TartanConnect club events.

    python -m scraper.scripts.export_tartanconnect [--dry-run]

Runs in one transaction on SUPABASE_DB_URL. TARTANCONNECT_DRY_RUN=true is the
same as --dry-run, which fetches and builds rows but writes nothing.
"""

import argparse
import os
import sys
from datetime import datetime, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.env import load_env
from app.models.models import AgentRun
from scraper.monitors.career_club.tartanconnect import TartanConnectScraper
from scraper.persistence.tartanconnect_events import (
    ensure_categories,
    ensure_host_orgs,
    sync_events,
)
from scraper.transforms.tartanconnect_events import build_events, host_names

CATEGORY_NAME = "TartanConnect"
# Of the runs that keep the rows of events. After the first one the API repeats it every day.
AGENT_VERSION = "tartanconnect_v2"


def scrape():
    resources = TartanConnectScraper(None).scrape_data_only()
    if not resources:
        raise RuntimeError("Scraped 0 TartanConnect events; refusing to continue")
    print(f"[ok] {len(resources)} TartanConnect events")
    return resources


def import_events(db: Session, resources) -> None:
    """File each event under the org of its host, which export_tartanconnect_groups imports."""
    run = AgentRun(agent_version=AGENT_VERSION)
    db.add(run)
    db.flush()
    print(f"[ok] agent run {run.id}")

    org_ids = ensure_host_orgs(db, host_names(resources))
    category_ids = ensure_categories(db, set(org_ids.values()), CATEGORY_NAME)
    print(f"[ok] {len(org_ids)} hosts")

    filed = [r for r in resources if r.metadata["group_id"] in org_ids]
    unfiled = {r.metadata["source_url"] for r in resources if r not in filed}
    sync_events(db, build_events(filed, org_ids, category_ids), run.id, unfiled)


def dry_run_report(resources):
    fake_org_ids = {group_id: n for n, group_id in enumerate(host_names(resources))}
    events = build_events(
        resources, fake_org_ids, {n: n for n in fake_org_ids.values()}
    )
    now = datetime.now(timezone.utc)
    upcoming = sum(e["start_datetime"] > now for e in events)

    print("[dry-run] nothing was written")
    print(f"[dry-run] {len(fake_org_ids)} orgs")
    print(
        f"[dry-run] {len(events)} events ({upcoming} upcoming), "
        f"{len(resources) - len(events)} duplicate listings dropped"
    )


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--dry-run", action="store_true", help="Fetch and parse only; write nothing"
    )
    args = parser.parse_args(argv)
    load_env()

    resources = scrape()
    if args.dry_run or os.getenv("TARTANCONNECT_DRY_RUN", "").lower() == "true":
        dry_run_report(resources)
        return
    with Session(create_engine(os.environ["SUPABASE_DB_URL"])) as db:
        import_events(db, resources)
        db.commit()


if __name__ == "__main__":
    sys.exit(main())
