import logging
from datetime import datetime, timedelta, timezone

import pytest
import requests

from app.models.event_occurrence import extend_occurrences
from app.models.models import AgentRun, EventOccurrence, Organization
from app.services import scraping
from scraper import jobs
from scraper.jobs import Job


@pytest.fixture(autouse=True)
def session(db, mocker):
    mocker.patch.object(jobs, "get_session", return_value=db)
    mocker.patch.object(db, "close")
    # The test itself is one transaction.
    mocker.patch.object(db, "commit", db.flush)


@pytest.fixture
def job(mocker, db):
    """A source that finds one club."""

    def save(db, run, found):
        db.add(Organization(name=found, type="CLUB"))
        db.flush()

    job = Job("clubs", mocker.Mock(return_value="Rowing"), save)
    mocker.patch.object(jobs, "JOBS", {"clubs": job})
    return job


def ran(db, hours):
    created_at = datetime.now(timezone.utc) - timedelta(hours=hours)
    db.add(AgentRun(agent_version="clubs", created_at=created_at))
    db.flush()


@pytest.mark.parametrize(("hours", "times"), [(None, 1), (23, 0), (25, 1)])
def test_a_source_is_read_once_a_day(db, job, hours, times):
    if hours:
        ran(db, hours)
    jobs.run_due()
    jobs.run_due()
    assert job.read.call_count == times
    assert db.query(Organization).count() == times


def test_a_source_can_be_read_less_often(db, job, mocker, logs):
    weekly = job._replace(every=timedelta(weeks=1))
    mocker.patch.object(jobs, "JOBS", {"clubs": weekly})
    ran(db, 6 * 24)
    jobs.run_due()
    assert not job.read.called
    db.query(AgentRun).update({"created_at": datetime.now(timezone.utc) - timedelta(8)})
    job.read.side_effect = requests.ConnectTimeout("no answer")
    jobs.run_due()
    assert job.read.called
    [record] = [r for r in logs.records if "could not be read" in r.message]
    assert record.levelno == logging.WARNING


def test_one_that_fails_does_not_stop_the_others(db, job, mocker, logs):
    broken = Job(
        "broken", mocker.Mock(side_effect=RuntimeError("changed")), mocker.Mock()
    )
    mocker.patch.object(jobs, "JOBS", {"broken": broken, "clubs": job})
    jobs.run_due()
    assert "broken failed" in logs.text
    assert db.query(Organization).one().name == "Rowing"
    assert jobs.is_due(db, broken)


@pytest.mark.parametrize(
    ("hours", "level"), [(30, logging.WARNING), (80, logging.ERROR)]
)
def test_a_site_may_be_away_for_a_while(db, job, logs, hours, level):
    ran(db, hours)
    job.read.side_effect = requests.ConnectTimeout("no answer")
    jobs.run_due()
    [record] = [r for r in logs.records if "could not be read" in r.message]
    assert record.levelno == level


def test_a_dry_run_writes_nothing(db, job, mocker):
    rollback = mocker.patch.object(db, "rollback")
    commit = mocker.patch.object(db, "commit")
    jobs.run(job, dry_run=True)
    assert rollback.called and not commit.called


def test_a_long_repeat_is_extended_as_time_goes_by(
    db, event_factory, recurrence_rule_factory
):
    now = datetime.now(timezone.utc)
    event = event_factory(start_datetime=now, end_datetime=now + timedelta(hours=1))
    rule = recurrence_rule_factory(
        event_id=event.id, start_datetime=now, until=now + timedelta(days=140)
    )
    rule.last_generated_at = event.last_updated_at = now - timedelta(days=30)
    db.flush()
    extend_occurrences(db)
    assert db.query(EventOccurrence).count() == 0  # It has all its dates.

    rule.until = None
    db.flush()
    extend_occurrences(db)
    assert db.query(EventOccurrence).count() > 20


def test_only_production_reads_by_itself(mocker, monkeypatch):
    thread = mocker.patch.object(scraping.threading, "Thread")
    for env, starts in (("development", 0), ("test", 0), ("production", 1)):
        monkeypatch.setenv("APP_ENV", env)
        scraping.start_scraping()
        assert thread.call_count == starts
