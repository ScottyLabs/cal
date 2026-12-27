"""Gunicorn entrypoint for the kennel-deployed API service.

Replaces the Dockerfile CMD that Railway used. Kennel allocates a port and
injects it as PORT, then routes the public domain to it through Caddy, so the
port is read at startup rather than hardcoded.
"""

import os

from gunicorn.app.base import BaseApplication
from gunicorn.config import Config
from gunicorn.glogging import Logger

from app import create_app
from app.services.calendar_sync import start_syncing
from app.services.email import start_sending
from app.services.scraping import start_scraping
from app.services.warming import start_warming
from app.utils.address import without_secrets


class AccessLog(Logger):
    """Without what an address keeps secret: the links to a schedule, to a plan and to unsubscribe, the codes of a sign-in, the keys of events that are not listed."""

    def atoms(self, resp, req, environ, request_time):
        atoms = super().atoms(resp, req, environ, request_time)
        path = without_secrets(environ.get("PATH_INFO", ""))
        atoms["r"] = f"{environ.get('REQUEST_METHOD')} {path}"
        atoms["f"] = "-"
        return atoms


class StandaloneApplication(BaseApplication):
    cfg: Config

    def __init__(self, app, options: dict):
        self.application = app
        self.options = options
        super().__init__()

    def load_config(self):
        for key, value in self.options.items():
            self.cfg.set(key, value)

    def load(self):
        return self.application


def main():
    port = os.getenv("PORT", "8080")

    app = create_app()
    options = {
        "bind": f"0.0.0.0:{port}",
        "workers": int(os.getenv("WEB_CONCURRENCY", "2")),
        "threads": int(os.getenv("GTHREADS", "4")),
        "timeout": int(os.getenv("TIMEOUT", "120")),
        # Kennel waits 10 seconds for the old version to stop. If it takes longer, the deploy fails and the old version comes back.
        "graceful_timeout": 6,
        "accesslog": "-",
        "logger_class": AccessLog,
        "errorlog": "-",
        # In the workers, because threads of this process do not survive the fork.
        "post_worker_init": lambda worker: (
            start_warming(app),
            start_syncing(),
            start_scraping(),
            start_sending(),
        ),
    }

    StandaloneApplication(app, options).run()


if __name__ == "__main__":
    main()
