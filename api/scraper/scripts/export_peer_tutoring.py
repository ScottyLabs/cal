# scraper/scripts/export_peer_tutoring.py
"""Import the drop-in peer tutoring schedule into Supabase.

    python -m scraper.scripts.export_peer_tutoring [--dry-run]

SASC_DRY_RUN=true is the same as --dry-run, which fetches and parses the page
but writes nothing.
"""

import sys

from app.env import load_env

ENV = load_env()

from scraper.monitors.academic.peer_tutoring import (  # noqa: E402
    PT_URL,
    PeerTutoringScraper,
)
from scraper.scripts.sasc import export_schedule, parse_dry_run  # noqa: E402


def main(argv=None):
    dry_run = parse_dry_run(__doc__, argv)
    schedule = PeerTutoringScraper(None).scrape_data_only()
    export_schedule(schedule, "Peer Tutoring", PT_URL, dry_run=dry_run)


if __name__ == "__main__":
    sys.exit(main())
