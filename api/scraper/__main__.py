"""Reads what others list about campus into the database.

python -m scraper                            when each source was read last
python -m scraper classes tutoring           read these now
python -m scraper classes --dry-run          say what would change, and write nothing
python -m scraper --due                      what the API does every hour
"""

import argparse
import logging

from app.env import load_env

ENV = load_env()

from app.sentry import init_sentry
from app.services.db import get_session, init_db
from scraper.jobs import JOBS, last_run, run, run_due


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="python -m scraper",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("source", nargs="*", help=", ".join(JOBS))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--due", action="store_true")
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
    elif args.source:
        for name in args.source:
            run(JOBS[name], dry_run=args.dry_run)
    else:
        db = get_session()
        for job in JOBS.values():
            last = last_run(db, job)
            print(f"{job.name:26}{f'{last:%Y-%m-%d %H:%M} UTC' if last else 'never'}")
        db.close()


if __name__ == "__main__":
    main()
