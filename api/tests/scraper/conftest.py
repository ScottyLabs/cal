import logging
from datetime import datetime, timezone

import pytest

from app.models.models import AgentRun


@pytest.fixture(autouse=True)
def logs(caplog):
    caplog.set_level(logging.INFO, logger="scraper")
    return caplog


@pytest.fixture
def agent_run(db):
    def add(name="earlier"):
        run = AgentRun(agent_version=name, finished_at=datetime.now(timezone.utc))
        db.add(run)
        db.flush()
        return run

    return add
