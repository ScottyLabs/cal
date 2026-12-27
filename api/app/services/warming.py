"""Asks a new worker for what the pages show first, so that no visitor waits for its connections to the database and for its first queries to be put together."""

import threading
from concurrent.futures import ThreadPoolExecutor

from flask import Flask

PATHS = (
    "/api/clubs",
    "/api/courses",
    "/api/events/campus",
    "/api/events/next",
    "/api/counts",
    "/api/courses/names",
    "/api/academic-dates",
    "/api/courses/15-122",
)


def warm_up(app: Flask) -> None:
    # Several at once, because a page asks for several at once, each on its own connection.
    with ThreadPoolExecutor(4) as threads:
        threads.map(lambda path: app.test_client().get(path), PATHS)


def start_warming(app: Flask) -> None:
    """In a thread, because Kennel stops a deploy that does not answer soon, also when it is the database that is slow."""
    threading.Thread(target=warm_up, args=(app,), name="warming", daemon=True).start()
