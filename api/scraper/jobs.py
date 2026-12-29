"""What is read, and when. The API runs run_due() every few minutes, see app/services/scraping.py."""

import logging
import threading
import time
from collections.abc import Callable, Iterable, Iterator, Sized
from datetime import date, datetime, timedelta, timezone
from functools import partial
from typing import Any, NamedTuple

import requests
from sqlalchemy import func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.event_occurrence import extend_occurrences
from app.models.models import AgentRun
from app.services.clean_up import clean_up
from app.services.db import get_session
from app.utils.date import today
from scraper import (
    academic_dates,
    calendars,
    campus,
    class_days,
    classes,
    course_info,
    course_sites,
    final_exams,
    health,
    logos,
    sasc,
    tartanconnect,
    university,
    web,
)

log = logging.getLogger(__name__)

EVERY = timedelta(days=1)
# One that failed is tried again after this.
RETRY = timedelta(hours=1)
# One that was killed is free after this. Whoever runs one says so every BEAT seconds.
LEASE = timedelta(minutes=3)
BEAT = 30
# Any number, the same everywhere.
LOCK = 842027
# Big pages take memory, which the server has little of.
AT_ONCE = threading.Semaphore(4)


class Job(NamedTuple):
    name: str
    # Asks the site, and raises if the answer is not what it should be. If it yields, each part is saved before it goes on.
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
        *(
            Job(name, partial(calendars.read, name), partial(calendars.save, name))
            for name in calendars.CALENDARS
        ),
        Job("class-days", class_days.read, class_days.save),
        Job("academic-dates", academic_dates.read, academic_dates.save),
        Job("course-sites", course_sites.read, course_sites.save),
        Job("final-exams", final_exams.read, final_exams.save),
        Job(
            "course-info",
            course_info.read,
            course_info.save,
            every=timedelta(weeks=1),
        ),
        Job("campus", campus.read, campus.save, every=timedelta(weeks=1)),
        Job("logos", logos.read, logos.save),
        # Not a site: the dates of events that repeat for longer than the dates we have.
        Job("later-dates", lambda today: None, lambda db, *_: extend_occurrences(db)),
        # Nor this.
        Job("clean-up", lambda today: None, lambda db, *_: clean_up(db)),
    )
}


# The runs that this process has claimed.
_claimed: set[int] = set()


def is_due(job: Job, last: datetime | None) -> bool:
    return last is None or datetime.now(timezone.utc) - last > job.every


def claim(job: Job, by_hand: bool = False) -> tuple[int, datetime] | None:
    """The id of a run and when it began, or None if it is not due or someone else is at it. One that did not finish is taken up again."""
    now = datetime.now(timezone.utc)
    free = func.coalesce(AgentRun.claimed_until, now) <= now
    if by_hand:
        free = or_(free, AgentRun.error.is_not(None))
    with get_session() as db:
        row = db.execute(
            insert(AgentRun)
            .values(agent_version=job.name, created_at=now, claimed_until=now + LEASE)
            .on_conflict_do_update(
                index_elements=[AgentRun.agent_version],
                index_where=AgentRun.finished_at.is_(None),
                set_={"claimed_until": now + LEASE, "error": None, "numbers": {}},
                where=free,
            )
            .returning(AgentRun.id, AgentRun.created_at)
        ).first()
        last = health.last_runs(db).get(job.name)
        if row is None or not (by_hand or is_due(job, last)):
            db.rollback()
            return None
        db.commit()
        _claimed.add(row.id)
        if health.is_late(job.every, last or row.created_at):
            log.error("%s was last read to the end %s", job.name, last or "never")
        return row.id, row.created_at


def renew() -> None:
    """Says that this process is still at its runs. A row that is locked is being saved."""
    ours = (
        select(AgentRun.id)
        .where(
            AgentRun.id.in_(_claimed),
            AgentRun.finished_at.is_(None),
            AgentRun.error.is_(None),
        )
        .with_for_update(skip_locked=True)
    )
    with get_session() as db:
        db.execute(
            update(AgentRun)
            .where(AgentRun.id.in_(ours))
            .values(claimed_until=datetime.now(timezone.utc) + LEASE),
            execution_options={"synchronize_session": False},
        )
        db.commit()


def run(job: Job, *, by_hand: bool = False) -> None:
    """Reads and saves one source. What fails leaves the events as they were, and is tried again later."""
    with AT_ONCE:
        _run(job, by_hand)


def _run(job: Job, by_hand: bool) -> None:
    claimed = claim(job, by_hand)
    if not claimed:
        log.log(
            logging.WARNING if by_hand else logging.DEBUG,
            "%s is being read by someone else",
            job.name,
        )
        return
    run_id, since = claimed
    log.info("Reading %s", job.name)
    start = time.monotonic()
    try:
        with web.visit(job.name, since, may_skip=not by_hand) as visit:
            try:
                for part in parts(job):
                    _save(job, run_id, part)
                numbers = {}
            except web.Unchanged:
                visit = None
                numbers = {"unchanged": 1}
        numbers["seconds"] = round(time.monotonic() - start)
        _finish(job, run_id, visit, numbers)
        log.info("%s took %s seconds", job.name, numbers["seconds"])
    except requests.RequestException as error:
        log.warning("%s could not be read: %s", job.name, error)
        _give_back(job, run_id, error, keep_pages=True)
    except Exception as error:
        log.exception("%s failed", job.name)
        # Maybe one of its pages was broken.
        _give_back(job, run_id, error, keep_pages=False)


def parts(job: Job) -> Iterator[Any]:
    found = job.read(today())
    if isinstance(found, Iterator):
        yield from found
    else:
        yield found


def _save(job: Job, run_id: int, found: Any) -> None:
    """All of it or nothing."""
    with get_session() as db:
        # Held until the end of the transaction, so that two never save at once.
        db.execute(select(func.pg_advisory_xact_lock(LOCK)))
        agent_run = db.get_one(AgentRun, run_id)
        if agent_run.finished_at:
            raise RuntimeError("Someone else was faster")
        job.save(db, agent_run, found)
        if "found" not in agent_run.numbers and isinstance(found, Sized) and found:
            agent_run.count(found=len(found))
        db.commit()


def _finish(
    job: Job, run_id: int, visit: web.Visit | None, numbers: dict[str, int]
) -> None:
    with get_session() as db:
        agent_run = db.get_one(AgentRun, run_id)
        agent_run.finished_at = datetime.now(timezone.utc)
        agent_run.count(**numbers)
        if visit:
            visit.saved(db, keep=job.every < web.IN_FULL)
        health.compare(db, agent_run)
        db.commit()


def _give_back(job: Job, run_id: int, error: Exception, keep_pages: bool) -> None:
    with get_session() as db:
        db.execute(
            update(AgentRun)
            .where(AgentRun.id == run_id, AgentRun.finished_at.is_(None))
            .values(
                claimed_until=datetime.now(timezone.utc) + RETRY,
                error=f"{type(error).__name__}: {error}"[:500],
            )
        )
        if not keep_pages:
            web.forget(db, job.name)
        db.commit()


def try_out(job: Job) -> None:
    """Does everything and then takes it back."""
    with get_session() as db:
        agent_run = AgentRun(
            agent_version=job.name, finished_at=datetime.now(timezone.utc)
        )
        for part in parts(job):
            db.add(agent_run)
            db.flush()
            job.save(db, agent_run, part)
        db.rollback()
    log.info("Dry run: nothing was written")


def run_all(jobs: Iterable[Job], *, by_hand: bool = False) -> None:
    """Side by side, because most of the time goes into waiting for a site. web.fetch() asks each site for one page at a time, and saving is one at a time too."""
    threads = [
        threading.Thread(
            target=run, args=(job,), kwargs={"by_hand": by_hand}, name=job.name
        )
        for job in jobs
    ]
    for thread in threads:
        # So that one that hangs does not keep the process from ending.
        thread.daemon = True
        thread.start()
    # A job stops asking at its limit, and then has this long to save.
    end = time.monotonic() + 1.5 * web.LIMIT
    while alive := [thread for thread in threads if thread.is_alive()]:
        if time.monotonic() > end:
            log.error("Given up: %s", ", ".join(thread.name for thread in alive))
            return
        alive[0].join(BEAT)
        try:
            renew()
        except Exception:
            log.warning("Could not renew the claims", exc_info=True)


def run_due() -> None:
    with get_session() as db:
        last = health.last_runs(db)
    run_all([job for job in JOBS.values() if is_due(job, last.get(job.name))])
