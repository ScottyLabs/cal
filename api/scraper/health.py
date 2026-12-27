"""Whether the sources are still read, and give what they gave before."""

import logging
from collections.abc import Iterable
from datetime import datetime, timedelta, timezone
from statistics import median
from typing import TYPE_CHECKING

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.models import AgentRun
from app.utils.date import DEFAULT_TZ

if TYPE_CHECKING:
    from scraper.jobs import Job

log = logging.getLogger(__name__)

# A site can be away for a while. It is a problem after so many times the interval of its job.
LATE = 3
# Runs that one is compared with.
BEFORE = 7


def last_runs(db: Session) -> dict[str, datetime]:
    """{job: when it was last read to the end}"""
    rows = db.execute(
        select(AgentRun.agent_version, func.max(AgentRun.finished_at))
        .where(AgentRun.finished_at.is_not(None))
        .group_by(AgentRun.agent_version)
    )
    return {name: finished_at for name, finished_at in rows}


def is_late(every: timedelta, since: datetime) -> bool:
    return datetime.now(timezone.utc) - since > LATE * every


def compare(db: Session, run: AgentRun) -> None:
    """A list that still can be read but has lost most of itself is an error too."""
    found = run.numbers.get("found")
    before = db.scalars(
        select(AgentRun.numbers["found"].as_integer())
        .where(
            AgentRun.agent_version == run.agent_version,
            AgentRun.id != run.id,
            AgentRun.numbers.has_key("found"),
        )
        .order_by(AgentRun.id.desc())
        .limit(BEFORE)
    ).all()
    if found is not None and before and found < median(before) / 2:
        log.error(
            "%s has %s, and had %s in the last runs",
            run.agent_version,
            found,
            ", ".join(map(str, before)),
        )


def status(db: Session, jobs: Iterable["Job"]) -> str:
    row = "{:26}{:18}{:>8}{:>8}{:>6}{:>9}{:>6}  {}".format
    lines = [row("", "last read", "seconds", "found", "new", "changed", "gone", "now")]
    for job in jobs:
        runs = select(AgentRun).where(AgentRun.agent_version == job.name)
        done = db.scalar(
            runs.where(AgentRun.finished_at.is_not(None))
            .order_by(AgentRun.finished_at.desc())
            .limit(1)
        )
        numbers = done.numbers if done else {}
        lines.append(
            row(
                job.name,
                _at(done.finished_at) if done and done.finished_at else "never",
                *(
                    numbers.get(name, "")
                    for name in ("seconds", "found", "new", "changed", "gone")
                ),
                _now(job, done, db.scalar(runs.where(AgentRun.finished_at.is_(None)))),
            ).rstrip()
        )
    return "\n".join(lines)


def _now(job: "Job", done: AgentRun | None, open: AgentRun | None) -> str:
    now = datetime.now(timezone.utc)
    if open and open.error:
        return f"failed, next try {_at(open.claimed_until or now)}: {open.error}"
    if open:
        is_running = open.claimed_until and open.claimed_until > now
        return "running" if is_running else "stopped halfway, goes on soon"
    if not done or not done.finished_at:
        return "due"
    if is_late(job.every, done.finished_at):
        return "late"
    if now - done.finished_at > job.every:
        return "due"
    return "unchanged" if done.numbers.get("unchanged") else ""


def _at(time: datetime) -> str:
    return f"{time.astimezone(DEFAULT_TZ):%b %d %I:%M %p}"
