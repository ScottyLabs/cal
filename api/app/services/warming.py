"""Asks a worker for what the pages show first: when it is new, and then again and again. So no visitor waits for its first queries, for a connection to the database that rested, or for an answer that just got too old."""

import threading
import time
from concurrent.futures import ThreadPoolExecutor

from flask import Flask

from app.api.request import RENEWED_EVERY, RENEWS

PATHS = (
    "/api/clubs",
    "/api/courses",
    "/api/events/campus",
    "/api/events/next",
    "/api/courses/names",
    "/api/academic-dates",
    "/api/courses/15-122",
)


def warm_up(app: Flask) -> None:
    # Several at once, because a page asks for several at once, each on its own connection.
    with ThreadPoolExecutor(4) as threads:
        threads.map(
            lambda path: app.test_client().get(path, environ_base={RENEWS: True}), PATHS
        )


def keep_warm(app: Flask) -> None:
    while True:
        warm_up(app)
        time.sleep(RENEWED_EVERY)


def start_warming(app: Flask) -> None:
    """In a thread, because Kennel stops a deploy that does not answer soon, also when it is the database that is slow."""
    threading.Thread(target=keep_warm, args=(app,), name="warming", daemon=True).start()
