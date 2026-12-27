"""The engine of the scraper, with sessions of their own like two workers have. So what it writes has to be deleted again."""

import json
import logging
from datetime import datetime, timedelta, timezone

import pytest
import requests
from sqlalchemy import delete, func, select, update

from app.models.event_occurrence import extend_occurrences
from app.models.models import AgentRun, EventOccurrence, Organization, ScrapePage
from app.services import scraping
from app.services.db import get_session
from app.utils import date as dates
from scraper import health, jobs, web
from scraper.jobs import Job

URL = "https://clubs.test/list"


@pytest.fixture(autouse=True)
def clean(engine):
    def clean():
        with get_session() as db:
            db.execute(delete(AgentRun))
            db.execute(delete(ScrapePage))
            db.execute(
                delete(Organization).where(Organization.unique_name.like("Club %"))
            )
            db.commit()

    clean()
    yield
    clean()


class Site:
    """Three pages with a club each."""

    def __init__(self):
        self.pages = {str(n): f"Club {n}" for n in (1, 2, 3)}
        self.asked = []
        self.made = 0
        self.fails = {}
        self.has_etags = False

    def get(self, url, params, timeout, headers={}):
        page = params["page"]
        self.asked.append(page)
        if page in self.fails:
            raise self.fails[page]
        answer = requests.Response()
        etag = json.dumps(self.pages[page])
        same = self.has_etags and headers["If-None-Match"] == etag
        answer.status_code = 304 if same else 200
        content = [self.pages[page], f"Run Date: {self.made}-dec-2026"]
        self.made += 1
        answer._content = b"" if same else json.dumps(content).encode()
        if self.has_etags:
            answer.headers["ETag"] = etag
        return answer


@pytest.fixture
def site(monkeypatch):
    site = Site()
    monkeypatch.setattr(web.session, "get", site.get)
    monkeypatch.setattr(web, "PAUSE", 0)
    return site


@pytest.fixture
def job(site, monkeypatch):
    def read(today):
        return [web.fetch(URL, params={"page": n}).json()[0] for n in "123"]

    def save(db, run, names):
        saved.append(names)
        known = set(db.scalars(select(Organization.unique_name)))
        db.add_all(Organization(name=n, type="CLUB") for n in names if n not in known)
        db.flush()

    saved = []
    job = Job("clubs", read, save)
    job.save.saved = saved
    monkeypatch.setattr(jobs, "JOBS", {"clubs": job})
    return job


def ago(**time):
    return datetime.now(timezone.utc) - timedelta(**time)


def ran(finished_at, **numbers):
    with get_session() as db:
        db.add(
            AgentRun(
                agent_version="clubs",
                created_at=finished_at,
                finished_at=finished_at,
                numbers=numbers,
            )
        )
        db.commit()


def change(table, **values):
    with get_session() as db:
        db.execute(update(table).values(**values))
        db.commit()


def last_run():
    with get_session() as db:
        return db.scalar(select(AgentRun).order_by(AgentRun.id.desc()).limit(1))


class Killed(BaseException):
    """Nothing catches it, as nothing notices a deploy."""


def test_a_run_that_is_killed_goes_on_where_it_was(job, site):
    site.fails["3"] = Killed()
    with pytest.raises(Killed):
        jobs.run(job)
    assert site.asked == ["1", "2", "3"] and not job.save.saved

    # Nobody else takes it while it may still be running.
    site.fails.clear()
    site.asked.clear()
    jobs.run_due()
    assert not site.asked

    change(AgentRun, claimed_until=ago(seconds=1))
    jobs.run_due()
    assert site.asked == ["3"]
    assert job.save.saved == [["Club 1", "Club 2", "Club 3"]]
    run = last_run()
    assert run.finished_at and run.numbers["found"] == 3
    jobs.run_due()
    assert site.asked == ["3"]


def test_pages_of_long_ago_are_asked_for_again(job, site):
    site.fails["3"] = Killed()
    with pytest.raises(Killed):
        jobs.run(job)
    site.fails.clear()
    site.asked.clear()
    change(AgentRun, claimed_until=ago(hours=7), created_at=ago(hours=8))
    change(ScrapePage, read_at=ago(hours=7))
    jobs.run(job)
    assert site.asked == ["1", "2", "3"]


@pytest.mark.parametrize(
    ("error", "asked_again"),
    # After a page that is not as expected, all of them may be broken.
    [(requests.ConnectTimeout(), ["3"]), (ValueError(), ["1", "2", "3"])],
)
def test_one_that_fails_waits_for_an_hour(job, site, logs, error, asked_again):
    site.fails["3"] = error
    jobs.run(job)
    assert type(error).__name__ in last_run().error
    [record] = [
        r for r in logs.records if r.name == "scraper.jobs" and r.levelno > logging.INFO
    ]
    assert (record.levelno == logging.ERROR) == isinstance(error, ValueError)

    site.fails.clear()
    site.asked.clear()
    jobs.run_due()
    assert not site.asked
    change(AgentRun, claimed_until=ago(seconds=1))
    jobs.run_due()
    assert site.asked == asked_again
    assert last_run().error is None


def test_one_that_fails_does_not_stop_the_others(job, monkeypatch):
    broken = Job("broken", lambda today: 1 / 0, lambda *_: None)
    monkeypatch.setattr(jobs, "JOBS", {"broken": broken, "clubs": job})
    jobs.run_due()
    assert job.save.saved


@pytest.mark.parametrize("has_etags", [True, False])
def test_what_has_not_changed_is_not_saved_again(job, site, has_etags, monkeypatch):
    site.has_etags = has_etags

    def saves_the_next_day():
        change(AgentRun, created_at=ago(days=1.1), finished_at=ago(days=1.1))
        change(ScrapePage, read_at=ago(days=1.1))
        site.asked.clear()
        job.save.saved.clear()
        jobs.run_due()
        assert site.asked == ["1", "2", "3"]
        assert ("unchanged" in last_run().numbers) == (not job.save.saved)
        return job.save.saved

    jobs.run(job)
    assert not saves_the_next_day()
    # What did not change is still there to read.
    site.pages["2"] = "Club 4"
    assert saves_the_next_day() == [["Club 1", "Club 4", "Club 3"]]
    assert not saves_the_next_day()
    monkeypatch.setattr(web, "CODE", "of the next version")
    assert saves_the_next_day()
    change(ScrapePage, saved_at=ago(days=8))
    assert saves_the_next_day()


@pytest.mark.parametrize(
    ("every", "hours", "reads"),
    [(1, 23, 0), (1, 25, 1), (7, 6 * 24, 0), (7, 8 * 24, 1)],
)
def test_a_source_is_read_when_it_is_due(job, monkeypatch, every, hours, reads):
    job = job._replace(every=timedelta(days=every))
    monkeypatch.setattr(jobs, "JOBS", {"clubs": job})
    ran(ago(hours=hours))
    jobs.run_due()
    jobs.run_due()
    assert len(job.save.saved) == reads


@pytest.mark.parametrize(("days", "is_late"), [(2, False), (4, True)])
def test_one_that_is_not_read_for_long_is_an_error(job, logs, days, is_late):
    ran(ago(days=days))
    jobs.claim(job)
    assert ("was last read to the end" in logs.text) == is_late


@pytest.mark.parametrize(
    ("before", "is_error"), [([5, 6, 5], False), ([9, 2, 10], True)]
)
def test_far_less_than_before_is_an_error(job, logs, before, is_error):
    for days, found in enumerate(before, 2):
        ran(ago(days=days), found=found)
    jobs.run(job)
    assert ("clubs has 3, and had" in logs.text) == is_error


def test_a_dry_run_writes_nothing(job):
    jobs.try_out(job)
    assert job.save.saved
    with get_session() as db:
        for table in (AgentRun, ScrapePage):
            assert not db.scalar(select(func.count()).select_from(table))


def test_the_state_of_a_job(job, site):
    def state():
        with get_session() as db:
            return health.status(db, [job]).splitlines()[1]

    assert "never" in state() and state().endswith("due")
    site.fails["2"] = requests.ConnectTimeout("no answer")
    jobs.run(job)
    assert "failed, next try" in state() and state().endswith("no answer")
    site.fails.clear()
    jobs.run(job, by_hand=True)
    assert state().split()[-1] == "3"


def test_the_day_is_that_of_pittsburgh(monkeypatch):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2027, 1, 19, 2, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(dates, "datetime", Clock)
    assert dates.today().day == 18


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
