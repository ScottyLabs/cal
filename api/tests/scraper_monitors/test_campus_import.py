from datetime import datetime, timedelta, timezone

import pytest

from app.models.models import AgentRun
from app.services import campus_import
from scraper.scripts.export_tartanconnect import AGENT_VERSION


@pytest.fixture
def imports(db, mocker):
    """Runs what a worker does, and returns how many imports that made."""
    mocker.patch.object(campus_import, "get_session", return_value=db)
    mocker.patch.object(db, "close")
    mocker.patch.object(campus_import, "fetch_groups_page")
    mocker.patch.object(campus_import, "parse_groups", return_value=[{}])
    mocker.patch.object(campus_import, "scrape", return_value=[])
    mocker.patch.object(campus_import, "import_groups")
    events = mocker.patch.object(campus_import, "import_events")
    start = datetime.min.replace(tzinfo=timezone.utc)
    mocker.patch.object(campus_import, "_not_before", start)

    def run():
        before = events.call_count
        campus_import.import_campus_if_due()
        return events.call_count - before

    return run


def test_the_first_import_is_left_to_a_person(db, imports):
    db.add(AgentRun(agent_version="tartanconnect_v1"))
    db.flush()
    assert imports() == 0


@pytest.mark.parametrize(("hours", "count"), [(23, 0), (25, 1)])
def test_it_is_repeated_every_day(db, imports, hours, count):
    ago = datetime.now(timezone.utc) - timedelta(hours=hours)
    db.add(AgentRun(agent_version=AGENT_VERSION, created_at=ago))
    db.flush()
    assert imports() == count
    # An hour between tries, also after one that fails.
    assert imports() == 0
