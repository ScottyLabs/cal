"""What keeps an event that was canceled from coming back with the next import. What people see of it is in models/cancellation.py.

Whoever canceled last counts, by hand or as a source that says so. A source that lists the event as before says nothing new. Another time or title is new, and so is that it is on when the same source had it as canceled.
"""

import re
from collections.abc import Iterable, Mapping
from datetime import datetime, timezone
from typing import Any, Protocol, TypeVar

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.models import Event, ImportBlock

# What does not tell two events apart: "Winter FAIR 2027 (Attendees)" is "The Winter FAIR".
_FILLER = {"a", "an", "and", "carnegie", "cmu", "mellon", "of", "the"}
# What a source says, and where it is found again.
_SAID = (
    "org_id",
    "title",
    "semester",
    "start_datetime",
    "end_datetime",
    "event_timezone",
    "location",
    "source_url",
    "ical_uid",
)


class Listed(Protocol):
    @property
    def event(self) -> Event: ...


L = TypeVar("L", bound=Listed)


def identity(event: Event | ImportBlock) -> tuple:
    """What events_unique_soc allows once."""
    return (
        event.org_id,
        event.title,
        event.semester,
        event.start_datetime.astimezone(timezone.utc),
        event.end_datetime.astimezone(timezone.utc),
        event.location,
    )


def words_of(title: str) -> set[str]:
    return set(re.findall(r"[a-z]+", title.casefold())) - _FILLER


def same_words(words: set[str], others: set[str], least: int = 2) -> bool:
    """One title has all words of the other, and at least so many."""
    return len(words & others) >= least and (words <= others or others <= words)


def block_import(db: Session, event: Event, was_canceled: bool) -> None:
    """Call it before a person deletes an event with all of its dates. `was_canceled`: others went to it."""
    if event.org.type == "PERSON":
        # No source has those.
        return
    source = None
    if event.agent_run:
        source = event.agent_run.agent_version
    elif event.calendar_source_id:
        source = calendar_name(event.calendar_source_id)
    elif not was_canceled:
        # Who typed it here and then links a calendar that has it too deletes one of the two.
        return
    said = {name: getattr(event, name) for name in _SAID}
    is_edited = bool(event.user_edited)
    db.add(ImportBlock(**said, source=source, is_edited=is_edited, says_so=False))


def calendar_name(source_id: int | None) -> str:
    return f"calendar {source_id}"


class ImportBlocks:
    """What is known when `source` is read. `sites`: what the links of the sources begin with that can list one event under other names and hosts."""

    def __init__(self, db: Session, source: str, sites: tuple[str, ...]):
        self.db, self.source, self.sites = db, source, sites
        latest = select(ImportBlock).order_by(ImportBlock.said_at.desc())
        self.all = list(db.scalars(latest))
        self.own = [row for row in self.all if row.source == source]
        # What the source said before of its listings.
        self.before: Mapping[Any, ImportBlock] = {}

    def is_same(self, one: Event | ImportBlock, other: Event | ImportBlock) -> bool:
        if identity(one) == identity(other):
            return True
        return (
            one.start_datetime == other.start_datetime
            and (one.source_url or "").startswith(self.sites)
            and (other.source_url or "").startswith(self.sites)
            and same_words(words_of(one.title), words_of(other.title))
        )

    def _is_about(self, row: ImportBlock, event: Event) -> bool:
        """Whether a row that is not about this listing says that its event was canceled."""
        if row.source != self.source:
            return self.is_same(row, event)
        # The source has it twice. If it says itself that one is canceled, the other is on.
        return not row.says_so and identity(row) == identity(event)

    def _write(self, listing: Listed, says_so: bool) -> None:
        said = {name: getattr(listing.event, name) for name in _SAID}
        said |= {"says_so": says_so, "is_edited": False}
        if not (row := self.before.get(listing)):
            row = ImportBlock(source=self.source)
            self.db.add(row)
        for name, value in said.items():
            setattr(row, name, value)
        row.said_at = datetime.now(timezone.utc)

    def find_news(self, off: Iterable[L]) -> list[L]:
        """Those that the source did not say are canceled before."""
        news = []
        for listing in off:
            before = self.before.get(listing)
            if not before or not before.says_so or _is_new(before, listing.event):
                news.append(listing)
            self._write(listing, says_so=True)
        return news

    def keeps_away(self, listing: Listed) -> bool:
        """Of an event that the source has as on, and that is not stored."""
        before = self.before.get(listing)
        if not before:
            if not any(self._is_about(row, listing.event) for row in self.all):
                return False
        elif before.says_so or (
            not before.is_edited and _is_new(before, listing.event)
        ):
            # The others can have it again too. Those that say that it is canceled still do.
            for row in list(self.all):
                if row is before or (
                    row.source != self.source
                    and not row.says_so
                    and self.is_same(row, before)
                ):
                    self.all.remove(row)
                    self.db.delete(row)
            return False
        self._write(listing, says_so=False)
        return True


def _is_new(before: ImportBlock, event: Event) -> bool:
    return (before.title, before.start_datetime) != (event.title, event.start_datetime)
