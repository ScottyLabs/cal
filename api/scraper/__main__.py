"""Reads what others list about campus into the database.

python -m scraper --status                   how each source is doing
python -m scraper classes tutoring           read these now
python -m scraper classes --dry-run          say what would change, and write nothing
python -m scraper --due                      what the API does every few minutes
"""

import argparse
import logging

from app.env import load_env

ENV = load_env()

from app.sentry import init_sentry
from app.services.db import get_session, init_db
from scraper.health import status
from scraper.jobs import JOBS, run_all, run_due, try_out


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="python -m scraper",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("source", nargs="*", help=", ".join(JOBS))
    parser.add_argument("--dry-run", action="store_true")
    what = parser.add_mutually_exclusive_group()
    what.add_argument("--due", action="store_true")
    what.add_argument("--status", action="store_true")
    args = parser.parse_args()
    if unknown := set(args.source) - JOBS.keys():
        parser.error(
            f"unknown source {', '.join(unknown)}, there are {', '.join(JOBS)}"
        )

    logging.basicConfig(
        level=logging.INFO, format="%(levelname)s %(name)s: %(message)s"
    )
    init_sentry(ENV)
    init_db()
    if args.due:
        run_due()
    elif args.source and not args.status:
        jobs = [JOBS[name] for name in args.source]
        if args.dry_run:
            for job in jobs:
                try_out(job)
        else:
            run_all(jobs, by_hand=True)
    else:
        with get_session() as db:
            print(status(db, JOBS.values()))


if __name__ == "__main__":
    main()
