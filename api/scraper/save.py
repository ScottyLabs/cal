"""The one way in which what a source lists gets into the database.

A source says what is listed now, and sync() makes the stored events equal to that. Only what differs is written, so an event keeps its row, and with it who goes there.
"""

import logging
from collections import defaultdict
from collections.abc import Callable, Hashable, Iterable
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import NamedTuple
from zoneinfo import ZoneInfo

from sqlalchemy import BigInteger, ColumnElement, and_, delete, literal, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from app.models.enums import FrequencyType
from app.models.event_occurrence import regenerate_event_occurrences_by_event_ids
from app.models.models import (
    AgentRun,
    Category,
    Event,
    GoingTitle,
    RecurrenceExdate,
    RecurrenceRule,
    UserSavedEvent,
)

log = logging.getLogger(__name__)

WEEKDAYS = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")
# Events whose dates are built at once.
BATCH = 500


class Weekly(NamedTuple):
    """When an event repeats."""

    # {"TU", "TH"}
    days: frozenset[str]
    # The first day it can be on, at the time it starts.
    start: datetime
    until: datetime
    # The starts that are left out.
    skip: frozenset[datetime] = frozenset()


@dataclass(eq=False)
class Listing:
    """One event of a source. `fields` are columns of events."""

    fields: dict
    weekly: Weekly | None = None

    def __post_init__(self):
        self.event = Event(**self.fields)


def identity(event: Event) -> tuple:
    """What events_unique_soc allows once."""
    return (
        event.org_id,
        event.title,
        event.semester,
        event.start_datetime.astimezone(timezone.utc),
        event.end_datetime.astimezone(timezone.utc),
        event.location,
    )


def match(
    listings: list[Listing],
    stored: list[Event],
    keys: Iterable[Callable[[Event], Hashable]],
) -> dict[Listing, Event]:
    """{listing: its stored row}, each a different one. The first key is tried for all of them, then the next for the ones that are left."""
    matched = {}
    for key in keys:
        taken = set(matched.values())
        rows = defaultdict(list)
        for row in reversed(stored):
            if row not in taken:
                rows[key(row)].append(row)
        for listing in listings:
            if listing not in matched and rows[key(listing.event)]:
                matched[listing] = rows[key(listing.event)].pop()
    return matched


def sync(
    db: Session,
    run: AgentRun,
    listings: list[Listing],
    source: ColumnElement[bool],
    keys: Iterable[Callable[[Event], Hashable]],
    *,
    whole: bool = False,
    most_gone: int | None = None,
    unsure: frozenset[str] = frozenset(),
) -> None:
    """Make the stored events of a source equal to `listings`.

    `source` finds the stored ones, and `keys` say which of them a listing is. An event that is no longer listed is deleted if it was still to come, or always when a source lists the `whole` of something, like a semester. If more than `most_gone` are missing the list is taken for incomplete, and nothing is deleted. `unsure` are links whose event is listed but could not be saved.

    What a manager made of an event stays as it is.
    """
    listed = [listing.event for listing in listings]
    stored = db.scalars(
        select(Event)
        .options(
            selectinload(Event.recurrence_rules).selectinload(
                RecurrenceRule.recurrence_exdates
            )
        )
        .where(
            or_(
                source,
                and_(
                    Event.org_id.in_({event.org_id for event in listed}),
                    Event.semester.in_({event.semester for event in listed}),
                ),
            )
        )
        # Older imports could leave several rows for one event. The last is the current one.
        .order_by(Event.agent_run_id.desc(), Event.id.desc())
    ).all()
    # Without a run it was added by a person or a linked calendar.
    ids = set(
        db.scalars(select(Event.id).where(source, Event.agent_run_id.is_not(None)))
    )
    imported = [row for row in stored if row.id in ids]
    matched = match(listings, imported, keys)

    now = datetime.now(timezone.utc)
    found = set(matched.values())
    gone = [
        row
        for row in imported
        if row not in found
        and (whole or row.start_datetime > now)
        and row.source_url not in unsure
    ]
    if most_gone is None:
        most_gone = max(25, (len(listings) + len(gone)) // 5)
    if len(gone) > most_gone:
        log.error(
            "%s events are missing from a list of %s, so none are deleted",
            len(gone),
            len(listings),
        )
        gone = []

    # Dates that the source does not have are a manager's too.
    ours = {
        row: listing
        for listing, row in matched.items()
        if not row.user_edited and (listing.weekly or not row.recurrence_rules)
    }
    new = [listing for listing in listings if listing not in matched]
    leaving = {*ours, *gone}
    staying = {identity(row) for row in stored if row not in leaving}
    while blocked := [r for r in ours if identity(ours[r].event) in staying]:
        for row in blocked:
            log.info("Skipped, its host has another such event: %s", row.title)
            del ours[row]
            staying.add(identity(row))
    for listing in [n for n in new if identity(n.event) in staying]:
        log.info("Skipped, its host has another such event: %s", listing.event.title)
        new.remove(listing)

    for row in gone:
        log.info("Deleted %s (%s)", row.title, row.start_datetime.date())
    db.execute(
        delete(Event).where(Event.id.in_([row.id for row in gone])),
        execution_options={"synchronize_session": False},
    )

    changed = {}
    for row, listing in ours.items():
        names = [k for k, v in listing.fields.items() if getattr(row, k) != v]
        if listing.weekly and not _repeats(row, listing.weekly):
            names.append("dates")
        if names:
            changed[row] = listing
            log.info("Updated %s: %s", row.title, ", ".join(names))
        if "title" in names or "org_id" in names:
            _keep_going(db, row)
    # Dates of a series can trade places, so all of them leave theirs first.
    for row in changed:
        row.semester = f"moving {row.id}"
    db.flush()
    for row, listing in changed.items():
        for name, value in listing.fields.items():
            setattr(row, name, value)
        row.agent_run_id = run.id
        row.last_updated_at = now
    for listing in new:
        listing.event.agent_run_id = run.id
        db.add(listing.event)
    for event, listing in [*changed.items(), *((n.event, n) for n in new)]:
        if listing.weekly:
            _repeat(db, event, listing.weekly)
    db.flush()

    build = [event.id for event in [*changed, *(n.event for n in new)]]
    for i in range(0, len(build), BATCH):
        regenerate_event_occurrences_by_event_ids(db, build[i : i + BATCH])
    log.info(
        "%s events: %s new, %s updated, %s deleted",
        len(listings),
        len(new),
        len(changed),
        len(gone),
    )


def _repeats(event: Event, weekly: Weekly) -> bool:
    """Whether it already does so."""
    return any(
        frozenset(rule.by_day or ()) == weekly.days
        and rule.start_datetime == weekly.start
        and rule.until == weekly.until
        and {date.exdate for date in rule.recurrence_exdates} == weekly.skip
        for rule in event.recurrence_rules
    )


def _repeat(db: Session, event: Event, weekly: Weekly) -> None:
    if not event.recurrence_rules:
        event.recurrence_rules.append(
            RecurrenceRule(frequency=FrequencyType.WEEKLY, interval=1)
        )
    rule = event.recurrence_rules[0]
    if rule.id:
        before = rule.start_datetime.astimezone(ZoneInfo(event.event_timezone))
        if set(rule.by_day) != weekly.days or before.time() != weekly.start.time():
            # It was for the old days and time.
            event.room = None
        db.execute(delete(RecurrenceExdate).where(RecurrenceExdate.rrule_id == rule.id))
        db.expire(rule, ["recurrence_exdates"])
    rule.by_day = [day for day in WEEKDAYS if day in weekly.days]
    rule.start_datetime = weekly.start
    rule.until = rule.orig_until = weekly.until
    rule.last_generated_at = None
    db.add_all(RecurrenceExdate(rrule=rule, exdate=day) for day in sorted(weekly.skip))


def _keep_going(db: Session, event: Event) -> None:
    """Who goes to a meeting every time chose its title, so a date about to get another one is added for them by itself."""
    db.execute(
        insert(UserSavedEvent)
        .from_select(
            ["user_id", "event_id"],
            select(GoingTitle.user_id, literal(event.id, BigInteger)).where(
                GoingTitle.org_id == event.org_id, GoingTitle.title == event.title
            ),
        )
        .on_conflict_do_nothing()
    )


def ensure_categories(db: Session, org_ids: set[int], name: str) -> dict[int, int]:
    """{org id: id of its category with this name}"""
    stored = db.query(Category).filter(
        Category.name == name, Category.org_id.in_(org_ids)
    )
    categories = {category.org_id: category for category in stored}
    for org_id in org_ids - categories.keys():
        categories[org_id] = Category(org_id=org_id, name=name)
        db.add(categories[org_id])
    db.flush()
    return {org_id: category.id for org_id, category in categories.items()}
