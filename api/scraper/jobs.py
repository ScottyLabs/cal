"""What is read, and when. The API runs run_due() every hour, see app/services/scraping.py."""

import logging
from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from functools import partial
from typing import Any, NamedTuple

import requests
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.event_occurrence import extend_occurrences
from app.models.models import AgentRun
from app.services.db import get_session
from scraper import (
    academic_dates,
    campus,
    classes,
    course_info,
    course_sites,
    final_exams,
    sasc,
    tartanconnect,
    university,
)

log = logging.getLogger(__name__)

EVERY = timedelta(days=1)
# A site can be away for a while after it is due, and that is only a problem after this.
PATIENCE = timedelta(days=2)
# Any number, the same everywhere.
LOCK = 842027


class Job(NamedTuple):
    name: str
    # Asks the site, and raises if the answer is not what it should be.
    read: Callable[[date], Any]
    # Makes the database equal to what was read.
    save: Callable[[Session, AgentRun, Any], None]
    every: timedelta = EVERY


JOBS = {
    job.name: job
    for job in (
        Job("tartanconnect", tartanconnect.read, tartanconnect.save),
        Job("classes", classes.read, classes.save),
        Job(
            "supplemental-instruction",
            partial(sasc.read, sasc.SI),
            lambda db, run, found: sasc.save(db, run, sasc.SI, found),
        ),
        Job(
            "tutoring",
            partial(sasc.read, sasc.TUTORING),
            lambda db, run, found: sasc.save(db, run, sasc.TUTORING, found),
        ),
        Job("university", university.read, university.save),
        Job("academic-dates", academic_dates.read, academic_dates.save),
        Job("course-sites", course_sites.read, course_sites.save),
        Job("final-exams", final_exams.read, final_exams.save),
        Job(
            "course-info",
            course_info.read,
            course_info.save,
            every=timedelta(weeks=1),
        ),
        # The last one, because it takes the longest.
        Job("campus", campus.read, campus.save, every=timedelta(weeks=1)),
    )
}


def last_run(db: Session, job: Job) -> datetime | None:
    return db.scalar(
        select(func.max(AgentRun.created_at)).where(AgentRun.agent_version == job.name)
    )


def is_due(db: Session, job: Job) -> bool:
    last = last_run(db, job)
    return last is None or datetime.now(timezone.utc) - last > job.every


def run(job: Job, *, dry_run: bool = False, only_if_due: bool = False) -> None:
    """All of it is saved or nothing. A dry run does everything and then takes it back."""
    found = job.read(date.today())
    db = get_session()
    try:
        # Held until the end of the transaction, so that two never save at once.
        db.execute(select(func.pg_advisory_xact_lock(LOCK)))
        if only_if_due and not is_due(db, job):
            return
        agent_run = AgentRun(agent_version=job.name)
        db.add(agent_run)
        db.flush()
        job.save(db, agent_run, found)
        if dry_run:
            db.rollback()
            log.info("Dry run: nothing was written")
        else:
            db.commit()
    finally:
        db.close()


def run_due() -> None:
    """A job that fails leaves everything as it was, and is tried again the next time."""
    db = get_session()
    try:
        last_runs = {job: last_run(db, job) for job in JOBS.values()}
        due = [job for job in JOBS.values() if is_due(db, job)]
    finally:
        db.close()
    for job in due:
        try:
            log.info("Reading %s", job.name)
            run(job, only_if_due=True)
        except requests.RequestException as error:
            last = last_runs[job]
            waited = (
                last is None or datetime.now(timezone.utc) - last > job.every + PATIENCE
            )
            log.log(
                logging.ERROR if waited else logging.WARNING,
                "%s could not be read: %s",
                job.name,
                error,
            )
        except Exception:
            log.exception("%s failed", job.name)

    db = get_session()
    try:
        extend_occurrences(db)
        db.commit()
    except Exception:
        log.exception("Could not extend repeating events")
    finally:
        db.close()
