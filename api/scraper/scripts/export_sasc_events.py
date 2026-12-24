# scraper/scripts/export_sasc_events.py
"""Import SASC workshops and events into Supabase.

    python -m scraper.scripts.export_sasc_events [--dry-run]

SASC_DRY_RUN=true is the same as --dry-run, which fetches the feed and builds
rows but writes nothing.
"""

import sys

from app.env import get_api_base_url, load_env

ENV = load_env()

from scraper.monitors.academic.sasc_events import (  # noqa: E402
    EVENT_URL_PREFIX,
    SascEventsScraper,
)
from scraper.scripts.sasc import parse_dry_run, upsert_sasc_org  # noqa: E402
from scraper.transforms.sasc_events import build_events  # noqa: E402

CATEGORY_NAME = "SASC Workshops"


def export_sasc_events(feed_events, dry_run=False):
    """Export the upcoming SASC events to Supabase
    - Upserts one event per listing, so an unchanged event keeps its ID.
    - Then deletes this source's future events that the feed no longer lists.
      Past events and other sources' events are never touched.
    """
    # An unknown group is an empty feed too, not an error.
    if not feed_events:
        raise RuntimeError("Scraped 0 SASC events; refusing to continue")
    print(f"[ok] {len(feed_events)} SASC events")

    if dry_run:
        for e in build_events(feed_events, None, None, None):
            print(
                f"[dry-run] {e['start_datetime']:%Y-%m-%d %H:%M}-{e['end_datetime']:%H:%M} "
                f"{e['title']} ({e['location']}) {e['source_url']}"
            )
        print("[dry-run] nothing was written")
        return

    # Imported here so a dry run needs no Supabase credentials or client.
    from scraper.persistence.api_occurrences import regenerate_occurrences
    from scraper.persistence.supabase_agent_run import insert_agent_run
    from scraper.persistence.supabase_categories import ensure_category
    from scraper.persistence.supabase_events import (
        delete_unlisted_future_events,
        insert_events,
    )
    from scraper.persistence.supabase_writer import get_supabase

    api_base_url = get_api_base_url()
    db = get_supabase()

    agent_run_id = insert_agent_run(db, agent_version="sasc_v1")
    print(f"[ok] agent run {agent_run_id}")

    org_id = upsert_sasc_org(db)
    category_id = ensure_category(db, [org_id], CATEGORY_NAME)[org_id]
    events = build_events(feed_events, org_id, category_id, agent_run_id)
    event_id_by_identity = insert_events(db, events)
    print(f"[ok] {len(events)} events")

    deleted = delete_unlisted_future_events(db, EVENT_URL_PREFIX, agent_run_id)
    print(f"[ok] deleted {len(deleted)} future events no longer listed")

    event_ids = sorted(set(event_id_by_identity.values()))
    failed = regenerate_occurrences(api_base_url, event_ids)
    if failed:
        raise RuntimeError(
            f"Occurrence regeneration failed for {len(failed)} of "
            f"{len(event_ids)} events. Events are saved; rerun to retry."
        )


def main(argv=None):
    dry_run = parse_dry_run(__doc__, argv)
    export_sasc_events(SascEventsScraper(None).scrape_data_only(), dry_run=dry_run)


if __name__ == "__main__":
    sys.exit(main())
