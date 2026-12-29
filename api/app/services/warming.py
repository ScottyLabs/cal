"""Looks again and again whether the answers that the server keeps are still true, and makes those again that are not, see the_same_for_all(). So no visitor waits for them, for the first queries of a new worker, or for a connection to the database that rested."""

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from flask import Flask

from app.api.request import RENEWED_EVERY, RENEWS

log = logging.getLogger(__name__)

KEPT = (
    "/api/clubs",
    "/api/courses",
    "/api/events/campus",
    "/api/events/next",
    "/api/events/crowds",
    "/api/courses/names",
    "/api/academic-dates",
    "/api/search",
)
# Not kept, but its first queries take a while.
FIRST = "/api/courses/15-122"


def warm_up(app: Flask, paths=KEPT) -> None:
    # Several at once, because a page asks for several at once, each on its own connection.
    with ThreadPoolExecutor(4) as threads:
        threads.map(
            lambda path: app.test_client().get(path, environ_base={RENEWS: True}), paths
        )


def keep_warm(app: Flask) -> None:
    paths = (*KEPT, FIRST)
    while True:
        try:
            warm_up(app, paths)
        except Exception:
            log.exception("Could not look at the kept answers")
        paths = KEPT
        time.sleep(RENEWED_EVERY)


def start_warming(app: Flask) -> None:
    """In a thread, because Kennel stops a deploy that does not answer soon, also when it is the database that is slow."""
    threading.Thread(target=keep_warm, args=(app,), name="warming", daemon=True).start()
