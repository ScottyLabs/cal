"""Runs the scraper every hour, which reads what is due. In production only, so that nobody's computer writes to a shared database."""

import logging
import os
import random
import subprocess
import sys
import threading
import time

from app.env import detect_env

log = logging.getLogger(__name__)

HOUR = 3600
# One that hangs must not keep the next ones from running.
TIMEOUT = HOUR / 2


def scrape_due() -> None:
    """In a process of its own, so that requests do not wait for a big page to be read, and its memory is given back."""
    subprocess.run(
        [sys.executable, "-m", "scraper", "--due"],
        env={**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, sys.path))},
        timeout=TIMEOUT,
        check=True,
    )


def _keep_scraping() -> None:
    # Each worker does this. At different times, the second one finds nothing to do.
    time.sleep(random.uniform(60, HOUR / 3))
    while True:
        try:
            scrape_due()
        except Exception:
            log.exception("The scraper stopped")
        time.sleep(HOUR)


def start_scraping() -> None:
    if detect_env() == "production":
        threading.Thread(target=_keep_scraping, name="scraping", daemon=True).start()
