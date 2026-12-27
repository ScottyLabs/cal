"""Runs the scraper every few minutes, which reads what is due and goes on with what a deploy stopped. In production only, so that nobody's computer writes to a shared database."""

import logging
import os
import random
import subprocess
import sys
import threading
import time

from app.env import detect_env

log = logging.getLogger(__name__)

SECONDS_BETWEEN_CHECKS = 600


def scrape_due() -> None:
    """In a process of its own, so that requests do not wait for a big page to be read, and its memory is given back."""
    subprocess.run(
        [sys.executable, "-m", "scraper", "--due"],
        env={**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, sys.path))},
        check=True,
    )


def _keep_scraping() -> None:
    # Each worker does this, and one source is only ever read by one of them.
    time.sleep(random.uniform(30, 180))
    while True:
        try:
            scrape_due()
        except Exception:
            log.exception("The scraper stopped")
        time.sleep(SECONDS_BETWEEN_CHECKS)


def start_scraping() -> None:
    if detect_env() == "production":
        threading.Thread(target=_keep_scraping, name="scraping", daemon=True).start()
