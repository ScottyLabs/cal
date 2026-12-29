"""The one way in which events that are listed somewhere else get into the database: by the scraper, and from a linked calendar.

A source says what is listed now, and sync() makes the stored events equal to that. Only what differs is written, so an event keeps its row, and with it who goes there.
"""

import logging
import re
from collections import Counter, defaultdict
from collections.abc import Callable, Hashable, Iterable
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, NamedTuple, TypeVar
from zoneinfo import ZoneInfo

from sqlalchemy import (
    BigInteger,
    ColumnElement,
    Select,
    and_,
    delete,
    false,
    func,
    literal,
    or_,
    select,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.cancellation import remember_canceled
from app.models.dates import WEEKDAYS, dates_of
from app.models.enums import FrequencyType
from app.models.event_occurrence import (
    WITH_RULES,
    Changes,
    build_occurrences,
    dates_in_rule,
    go_only_on,
    move_to_clock,
    occurrences_of,
)
from app.models.goes_on import RUN_HERE, go_on_as, hand_over, split_here
from app.models.going import anyone_goes, day_of
from app.models.models import (
    AgentRun,
    Category,
    Event,
    EventOccurrence,
    EventOverride,
    GoingDate,
    GoingTitle,
    ImportBlock,
    RecurrenceExdate,
    RecurrenceRdate,
    RecurrenceRule,
    UserSavedEvent,
)
from app.services.import_blocks import (
    ImportBlocks,
    calendar_name,
    identity,
    same_words,
    words_of,
)
from app.services.place_in_text import UNKNOWN, place_in_text
from app.services.signup_in_text import signup_in_text
from app.services.updates import tell_called_off, tell_changes, tell_gone

log = logging.getLogger(__name__)

# Events whose dates are built at once.
BATCH = 500


class Change(NamedTuple):
    """One date of a repeating event that is not like the others. None is as in the others."""

    # When it would be.
    date: datetime
    start: datetime | None = None
    end: datetime | None = None
    title: str | None = None
    description: str | None = None
    location: str | None = None


class Repeats(NamedTuple):
    """When an event repeats, as in an iCal rule. Without `until` and `count` it goes on. Without a `frequency` it has no pattern, only the dates in `extra`."""

    # The first day it can be on, at the time it starts.
    start: datetime
    # ("TU", "TH"), or ("2TU",) for the second Tuesday of a month
    by_day: tuple[str, ...] = ()
    until: datetime | None = None
    count: int | None = None
    frequency: str | None = "WEEKLY"
    interval: int = 1
    by_month: int | None = None
    by_month_day: int | None = None
    # The starts that are left out, and those that are added.
    skip: frozenset[datetime] = frozenset()
    extra: frozenset[datetime] = frozenset()
    changes: frozenset[Change] = frozenset()


class Rank(NamedTuple):
    """Of a source, among those that can list the same event."""

    # What its links begin with.
    site: str
    # Those of the better sources, and those of the others.
    better: tuple[str, ...]
    worse: tuple[str, ...]


def _listed_at(sites: tuple[str, ...]) -> ColumnElement[bool]:
    return or_(false(), *(Event.source_url.startswith(site) for site in sites))


@dataclass(eq=False)
class Listing:
    """One event of a source. `fields` are columns of events."""

    fields: dict
    repeats: Repeats | None = None
    # Its source says that it does not happen, or that these dates of it do not. That is more than not listing them.
    is_canceled: bool = False
    canceled: frozenset[datetime] = frozenset()

    def __post_init__(self):
        text = self.fields["title"], self.fields.get("description")
        is_known = not UNKNOWN.fullmatch(self.fields["location"])
        self.fields["place_in_text"] = None if is_known else place_in_text(*text)
        # Unless its source has it apart from the text.
        self.fields.setdefault("source_signup_url", signup_in_text(text[1]))
        self.event = Event(**self.fields)

    def dates(self, now: datetime) -> list[dict]:
        """As occurrences_of() has those of a stored event."""
        rules = [_rule(self.repeats)] if self.repeats else []
        fields = {"kind": "event", **self.fields, "recurrence_rules": rules}
        return occurrences_of(Event(**fields), now)


# What says where an event is listed.
FROM_SOURCE = (
    "calendar_source_id",
    "agent_run_id",
    "ical_uid",
    "source_url",
    "also_at",
    "missing_since",
)


# From a calendar that its host linked, and from a site that the scraper reads.
LINKED = Event.calendar_source_id.isnot(None)
SCRAPED = Event.agent_run_id.isnot(None)


def _is_coming(event: Event, now: datetime) -> bool:
    """Whether one of its dates is still to come."""
    return any(row["start_datetime"] > now for row in occurrences_of(event, now))


def _is_ours(event: Event) -> bool:
    """Whether people here made something of it that its source knows nothing of."""
    return not event.is_class and bool(event.user_edited or event.guest_list)


def _leave_out(
    db: Session, event: Event, canceled: frozenset[datetime], now: datetime
) -> bool:
    """Takes these dates out of an event with a rule of its own, by their day, because it can have another time here."""
    if not event.recurrence_rules:
        return False
    zone = event.event_timezone
    days = {day_of(start, zone) for start in canceled}
    starts = [
        start for start, _ in dates_in_rule(event, now) if day_of(start, zone) in days
    ]
    [rule] = event.recurrence_rules
    db.add_all(RecurrenceExdate(rrule_id=rule.id, exdate=start) for start in starts)
    return bool(starts)


Row = TypeVar("Row", Event, ImportBlock)


def match(
    listings: list[Listing],
    stored: list[Row],
    keys: Iterable[Callable[[Any], Hashable]],
) -> dict[Listing, Row]:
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


def _find_before(
    listings: list[Listing],
    own: list[ImportBlock],
    exact: Iterable[Callable[[Any], Hashable]],
    keys: Iterable[Callable[[Any], Hashable]],
) -> dict[Listing, ImportBlock]:
    """{listing: what is known of it}. What was edited here can have another time, place or title than its source says, so `keys` that are less `exact` find it too."""

    def when_and_where(row: Event | ImportBlock):
        return row.start_datetime, row.end_datetime, row.location

    found = match(listings, own, exact)
    edited = [row for row in own if row.is_edited and row not in found.values()]
    left = [listing for listing in listings if listing not in found]
    return found | match(left, edited, (*keys, when_and_where))


def sync(
    db: Session,
    run: AgentRun | None,
    listings: list[Listing],
    source: ColumnElement[bool],
    keys: Iterable[Callable[[Event], Hashable]],
    *,
    whole: bool = False,
    most_gone: float | None = None,
    unsure: Callable[[Event], bool] = lambda row: False,
    no_event: Callable[[Event], bool] = lambda row: False,
    quiet: Callable[[Event], bool] = lambda row: False,
    rank: Rank | None = None,
) -> None:
    """Make the stored events of a source equal to `listings`.

    `source` finds the stored ones, and `keys` say which of them a listing is. An event that is no longer listed is deleted if it was still to come, or always when a source lists the `whole` of something, like a semester. If more than `most_gone` are missing the list is taken for incomplete, and nothing is deleted. `unsure` is for a row that may still be listed, and stays. `no_event` is for one that is listed as something else, such as a sale, and goes also when it has started. One that is `quiet` goes without a word to those who go. With a `rank`, what several sources have is kept from the best, and who goes to another goes to that. An event that is run here is better than any, and one from the calendar that its host linked is better than those of the scraper.

    The scraper has a `run`, and leaves alone what it did not add.

    What a manager made of an event stays as it is. When its source no longer has it, it is one of CMU Cal alone, and so is one that people sign up for here, as long as someone runs it: they are told. What the source says is canceled is canceled here too, whatever was made of it, and so is the same event of another source. No source brings back what was canceled, see import_blocks.py.
    """
    listed = [listing.event for listing in listings]
    off = [listing for listing in listings if listing.is_canceled]
    listings = [listing for listing in listings if not listing.is_canceled]
    stored = db.scalars(
        select(Event)
        .options(*WITH_RULES)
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
    ids = set(db.scalars(select(Event.id).where(source)))
    imported = [
        row for row in stored if row.id in ids and (row.agent_run_id or not run)
    ]
    matched = match(listings, imported, keys)
    left = [row for row in imported if row not in set(matched.values())]
    called_off = set(match(off, left, keys).values())
    # A series there, of which a host made one date here.
    called_off |= {
        row
        for listing, row in matched.items()
        if row.user_edited and not row.recurrence_rules and listing.canceled
        if day_of(row.start_datetime, row.event_timezone)
        in {day_of(start, row.event_timezone) for start in listing.canceled}
    }
    # Classes and exams are as the university has them.
    blocks = None
    if listed and listed[0].kind not in ("class", "evening", "exam"):
        name = run.agent_version if run else calendar_name(listed[0].calendar_source_id)
        sites = (*rank.better, rank.site, *rank.worse) if rank else ()
        blocks = ImportBlocks(db, name, sites)
        # One that is stored would take what is known of another date on its page.
        unstored = [listing for listing in listings if listing not in matched]
        # The keys of the others find any session of a course.
        exact = keys if rank or not run else (identity,)
        blocks.before = _find_before([*unstored, *off], blocks.own, exact, keys)
        news = [
            listing
            for listing in blocks.find_news(off)
            # Posted again, in another place.
            if not any(blocks.is_same(listing.event, x.event) for x in listings)
        ]
        called_off |= _of_others(db, news, stored, imported, rank)
    now = datetime.now(timezone.utc)
    doubled, stay = {}, set()
    if blocks:
        run_here = set(db.scalars(select(Event.id).where(source, RUN_HERE)))
        better: ColumnElement[bool] = false()
        if rank:
            at_worse = and_(_listed_at(rank.worse), RUN_HERE)
            better = or_(_listed_at(rank.better), at_worse)
        by_host = and_(
            Event.id.not_in(ids),
            Event.is_listed,
            or_(RUN_HERE, LINKED if run else false()),
        )
        theirs = _doubles(db, listings, better, by_host)
        own = {row for row in imported if row.id not in run_here}
        away = {row for x, row in matched.items() if x not in theirs}
        twins = _doubles(db, own - away, better, by_host)
        doubled = _hand_over(db, twins)
        stay = twins.keys() - doubled.keys()
        # One that only now moves there is told so first.
        left_out = {x for x in theirs if x not in matched or matched[x] in doubled}
        listings = [x for x in listings if x not in left_out]
        matched = {x: row for x, row in matched.items() if x not in left_out}
        if rank:
            # The soonest one, of a series that is listed there date by date.
            links = {
                theirs[x]: x.event.source_url
                for x in sorted(left_out, key=lambda x: x.event.start_datetime)[::-1]
            }
            was_here = Event.also_at.startswith(rank.site)
            for row in db.scalars(
                select(Event).where(or_(Event.id.in_(links), was_here))
            ):
                if row not in called_off:
                    row.also_at = links.get(row.id)

    found = set(matched.values()) | stay
    gone = [
        row
        for row in imported
        if row not in found | called_off
        and (whole or _is_coming(row, now) or no_event(row))
        and (row in doubled or not unsure(row))
    ]
    for row in [row for row in gone if row.also_at and row not in doubled]:
        if row.recurrence_rules:
            # The other site has each date of it by itself.
            continue
        # From now on it is that of the other site, which finds it by its link.
        row.source_url, row.also_at = row.also_at, None
        if not run:
            row.calendar_source_id = row.ical_uid = None
            row.agent_run_id = db.scalar(select(func.max(AgentRun.id)))
        gone.remove(row)
    if most_gone is None:
        most_gone = max(25, (len(listings) + len(gone)) // 5)
    if len(gone) > most_gone:
        log.error(
            "%s events are missing from a list of %s, so none are deleted",
            len(gone),
            len(listings),
        )
        gone = []
    for row in [row for row in gone if row not in doubled and _is_ours(row)]:
        if tell_gone(db, [row, *split_here(db, row)]):
            for name in FROM_SOURCE:
                setattr(row, name, None)
            gone.remove(row)
    for row in list(called_off):
        called_off |= set(split_here(db, row))
    gone += [
        row
        for row in called_off
        if whole or row.recurrence_rules or row.end_datetime > now
    ]
    # An event that was edited here still has its own rule.
    fewer = [
        part
        for listing, row in matched.items()
        if listing.canceled and row.user_edited
        for part in (row, *split_here(db, row))
        if _leave_out(db, part, listing.canceled, now)
    ]

    # No page that is read makes an event stop repeating, so such a rule is a manager's too.
    ours = {
        row: listing
        for listing, row in matched.items()
        if not row.user_edited
        and (listing.repeats or not row.recurrence_rules or not run)
    }
    new = [
        listing
        for listing in listings
        if listing not in matched
        and not _is_of_edited(listing.event, imported)
        and not (blocks and blocks.keeps_away(listing))
    ]
    leaving = {*ours, *gone}
    # The database allows an event once, and some lists have one twice.
    staying = {identity(row) for row in stored if row not in leaving}
    while blocked := _blocked(ours, staying):
        log.info("Skipped, its host has another such event: %s", blocked.title)
        del ours[blocked]
        staying.add(identity(blocked))
    staying |= {identity(listing.event) for listing in ours.values()}
    for listing in list(new):
        if identity(listing.event) in staying:
            log.info(
                "Skipped, its host has another such event: %s", listing.event.title
            )
            new.remove(listing)
        staying.add(identity(listing.event))

    # What goes on as another event is not canceled, and neither is what was no event and has started.
    canceled = remember_canceled(
        db,
        [
            row.id
            for row in gone
            if row not in doubled
            and (whole or _is_coming(row, now) or row in called_off)
            and not quiet(row)
        ],
    )
    # Those who go to one week of another section see it on their calendar.
    classes = {row.id for row in gone if row.is_class}
    for row in gone:
        log.info("Deleted %s (%s)", row.title, row.start_datetime.date())
    db.execute(
        delete(Event).where(Event.id.in_([row.id for row in gone])),
        execution_options={"synchronize_session": False},
    )

    changed = {}
    for row, listing in ours.items():
        names = [k for k, v in listing.fields.items() if getattr(row, k) != v]
        if _how(row) != listing.repeats:
            names.append("dates")
        if names:
            changed[row] = listing
            log.info("Updated %s: %s", row.title, ", ".join(names))
        if "title" in names or "org_id" in names:
            keep_going(db, row)
        if "event_timezone" in names:
            move_to_clock(db, row, listing.fields["event_timezone"])
    # A host can have edited one since it was read, and then it is theirs.
    locked = (
        select(Event.id, Event.user_edited)
        .where(Event.id.in_([row.id for row in changed if not row.is_class]))
        .order_by(Event.id)
        .with_for_update()
    )
    edited = {id for id, by in db.execute(locked) if by}
    changed = {row: x for row, x in changed.items() if row.id not in edited}
    # What someone said about one date of a class follows it. The new rule does not say when it was.
    said = select(GoingDate.event_id).where(
        GoingDate.event_id.in_([row.id for row in changed if row.is_class])
    )
    class_dates = dates_of(db, Event.id.in_(said))
    # Dates of a series can trade places, so all of them leave theirs first.
    for row in changed:
        row.semester = f"moving {row.id}"
    db.flush()
    for row, listing in changed.items():
        for name, value in listing.fields.items():
            setattr(row, name, value)
        row.agent_run_id = run and run.id
        row.last_updated_at = now
    for listing in new:
        listing.event.agent_run_id = run and run.id
        db.add(listing.event)
    for event, listing in [*changed.items(), *((n.event, n) for n in new)]:
        _repeat(db, event, listing.repeats)
    db.flush()

    _go_on(db, changed, [listing.event for listing in new])
    followed = {date.event_id for date in class_dates}
    build = [
        event.id
        for event in [*changed, *(n.event for n in new), *fewer]
        if not event.is_class or event.id in followed
    ]
    off_ids = {row.id for row in called_off}
    tell_called_off(db, [row for row in canceled if row.event_id in off_ids])
    canceled = [row for row in canceled if row.event_id not in classes | off_ids]
    changes = Changes([], canceled)
    for i in range(0, len(build), BATCH):
        moves, dropped = build_occurrences(
            db, build[i : i + BATCH], class_dates=class_dates
        )
        changes.moves.extend(moves)
        changes.canceled.extend(dropped)
    tell_changes(db, build, changes)
    if blocks:
        if rank:
            worse = select(Event).where(_listed_at(rank.worse), ~RUN_HERE)
            _join(db, worse, source, false())
            _join(db, select(Event).where(source, ~RUN_HERE), false(), by_host)
        elif not run:
            take_over(db, listed[0].org_id, source, SCRAPED)
    if run:
        run.count(
            found=len(listings), new=len(new), changed=len(changed), gone=len(gone)
        )
    log.info(
        "%s events: %s new, %s updated, %s deleted",
        len(listings),
        len(new),
        len(changed),
        len(gone),
    )


def _of_others(
    db: Session,
    canceled: list[Listing],
    stored: Iterable[Event],
    imported: list[Event],
    rank: Rank | None,
) -> set[Event]:
    """The same events as other sources have them, but for those that are run here."""
    same = {identity(listing.event) for listing in canceled}
    ids = {row.id for row in stored if row not in imported and identity(row) in same}
    if rank:
        others = _listed_at((*rank.better, *rank.worse))
        ids |= set(_doubles(db, canceled, others, false()).values())
    return set(db.scalars(select(Event).where(Event.id.in_(ids), ~RUN_HERE)))


Listed = TypeVar("Listed", Listing, Event)


def _doubles(
    db: Session,
    events: Iterable[Listed],
    others: ColumnElement[bool],
    by_host: ColumnElement[bool],
) -> dict[Listed, int]:
    """{event: the id of the same one} among the `others`, or among those `by_host` that have the same host. It is on at the same time, and one title has all words of the other, at least two of them if the hosts differ. One that repeats is only the same as another that does, on most of its dates until that ends."""
    now = datetime.now(timezone.utc)
    stored, last = defaultdict(list), {}
    for id, org_id, title, start, is_other, is_by_host in db.execute(
        select(
            Event.id,
            Event.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            others,
            by_host,
        )
        .join(Event.event_occurrences)
        .where(or_(others, by_host), EventOccurrence.start_datetime > now)
    ):
        host = org_id if is_by_host else None
        stored[start].append((id, words_of(title), is_other, host))
        last[id] = max(start, last.get(id, start))
    doubles = {}
    for one in events if stored else ():
        org_id = (one.event if isinstance(one, Listing) else one).org_id
        dates = one.dates(now) if isinstance(one, Listing) else occurrences_of(one, now)
        coming = [date for date in dates if date["start_datetime"] > now]
        same = Counter()
        for date in coming:
            words = words_of(date["title"])
            for id, theirs, is_other, host in stored.get(date["start_datetime"], ()):
                is_theirs = host == org_id and same_words(words, theirs, least=1)
                if is_theirs or is_other and same_words(words, theirs):
                    same[id] += 1
        for id, number in same.most_common(1):
            during = sum(date["start_datetime"] <= last[id] for date in coming)
            if len(coming) == 1 or number > 1 and 2 * number >= during:
                doubles[one] = id
    return doubles


def _hand_over(db: Session, doubles: dict[Event, int]) -> dict[Event, int]:
    """Gives their people to the better ones. Gives those that can be deleted: one stays for who goes to it, off all lists, when the better one takes sign-ups. Nobody signs them up, because the host would see their names."""
    left = {}
    for event, other in doubles.items():
        to = db.get_one(Event, other)
        keep_going(db, event)
        if to.guest_list and not event.guest_list and anyone_goes(db, event):
            event.is_listed = False
            continue
        if to.recurrence_rules and not event.recurrence_rules:
            answers = db.query(GoingDate).filter_by(event_id=event.id).all()
            day = day_of(event.start_datetime, to.event_timezone)
            go_only_on(db, event, day, answers)
        hand_over(db, event, other)
        left[event] = other
    return left


def _join(
    db: Session,
    events: Select[tuple[Event]],
    others: ColumnElement[bool],
    by_host: ColumnElement[bool],
) -> None:
    """Deletes those of the `events` that are there as a better one too, see _doubles()."""
    coming = Event.event_occurrences.any(EventOccurrence.start_datetime > func.now())
    rows = db.scalars(events.where(coming).options(*WITH_RULES)).all()
    doubled = _doubles(db, rows, others, by_host)
    gone = _hand_over(db, doubled)
    for row, other in gone.items():
        if not row.calendar_source_id:
            db.get_one(Event, other).also_at = row.source_url
    db.flush()
    db.execute(
        delete(Event).where(Event.id.in_([row.id for row in gone])),
        execution_options={"synchronize_session": False},
    )


def take_over(
    db: Session,
    org_id: int,
    better: ColumnElement[bool],
    others: ColumnElement[bool] = or_(SCRAPED, LINKED),
) -> None:
    """What a host has itself is there once: the `others` of it that are the same go. Call it after `better` has its dates."""
    weaker = select(Event).where(
        Event.org_id == org_id, Event.kind == "event", others, ~RUN_HERE
    )
    _join(db, weaker, false(), and_(better, Event.is_listed))


def _series_uid(event: Event) -> str:
    """Google ends a series where someone changes "this and following events", and lists the rest as "abc_R20270205T170000@google.com"."""
    return re.sub(r"_R\d{8}(T\d{6}Z?)?(?=@|$)", "", event.ical_uid or "")


def _is_of_edited(event: Event, stored: list[Event]) -> bool:
    """Whether it is the rest of a series that someone edited here, which has all of its dates still."""
    if _series_uid(event) == (event.ical_uid or ""):
        return False
    before = [
        row
        for row in stored
        if _series_uid(row) == _series_uid(event)
        and row.start_datetime < event.start_datetime
    ]
    last = max(before, key=lambda row: row.start_datetime, default=None)
    return last is not None and bool(last.user_edited)


def _go_on(db: Session, changed: Iterable[Event], new: Iterable[Event]) -> None:
    """Finds what a series that lost its last dates goes on as. Other calendars than that of Google give the rest a UID that says nothing, but not another title."""
    now = datetime.now(timezone.utc)
    series = [row for row in changed if row.recurrence_rules and not row.is_class]
    for later in sorted(new, key=lambda event: event.start_datetime):
        uid = _series_uid(later)
        is_split = uid != (later.ical_uid or "")
        for event in reversed(series):
            same = _series_uid(event) == uid if is_split else event.title == later.title
            if not same:
                continue
            left = {row["start_datetime"] for row in occurrences_of(event, now)}
            dates = select(EventOccurrence.start_datetime).where(
                EventOccurrence.event_id == event.id
            )
            lost = {day for day in db.scalars(dates) if left and day > max(left)}
            if lost and (is_split or later.start_datetime in lost):
                go_on_as(db, event, later, min(lost), left)
                series.append(later)
                break


def _blocked(ours: dict[Event, Listing], staying: set[tuple]) -> Event | None:
    """A row that would become the same as another one."""
    taken = set(staying)
    for row, listing in ours.items():
        key = identity(listing.event)
        if key in taken:
            return row
        taken.add(key)
    return None


def _how(event: Event) -> Repeats | None:
    """How a stored event repeats, to compare."""
    if not event.recurrence_rules:
        return None
    rule = event.recurrence_rules[0]
    return Repeats(
        start=rule.start_datetime,
        by_day=in_order(rule.by_day or ()),
        until=rule.until,
        count=rule.count,
        frequency=rule.frequency and rule.frequency.value,
        interval=rule.interval,
        by_month=rule.by_month,
        by_month_day=rule.by_month_day,
        skip=frozenset(date.exdate for date in rule.recurrence_exdates),
        extra=frozenset(date.rdate for date in rule.recurrence_rdates),
        changes=frozenset(
            Change(
                o.recurrence_date,
                o.new_start,
                o.new_end,
                o.new_title,
                o.new_description,
                o.new_location,
            )
            for o in rule.event_overrides
        ),
    )


def in_order(days: Iterable[str]) -> tuple[str, ...]:
    return tuple(sorted(days, key=lambda day: (WEEKDAYS.index(day[-2:]), day)))


def _repeat(db: Session, event: Event, repeats: Repeats | None) -> None:
    """Writes how an event repeats, if that is not how it is stored."""
    before = _how(event)
    if before == repeats:
        return
    if before:
        tz = ZoneInfo(event.event_timezone)
        if not repeats or (before.by_day, before.start.astimezone(tz).time()) != (
            repeats.by_day,
            repeats.start.astimezone(tz).time(),
        ):
            # It was for the old days and time.
            event.room = None
        # The database deletes its dates with it.
        db.execute(delete(RecurrenceRule).where(RecurrenceRule.event_id == event.id))
        db.expire(event, ["recurrence_rules"])
    if repeats:
        event.recurrence_rules.append(_rule(repeats))


def _rule(repeats: Repeats) -> RecurrenceRule:
    return RecurrenceRule(
        frequency=repeats.frequency and FrequencyType[repeats.frequency],
        interval=repeats.interval,
        start_datetime=repeats.start,
        until=repeats.until,
        count=repeats.count,
        by_day=list(repeats.by_day),
        by_month=repeats.by_month,
        by_month_day=repeats.by_month_day,
        recurrence_exdates=[RecurrenceExdate(exdate=date) for date in repeats.skip],
        recurrence_rdates=[RecurrenceRdate(rdate=date) for date in repeats.extra],
        event_overrides=[
            EventOverride(
                recurrence_date=change.date,
                new_start=change.start,
                new_end=change.end,
                new_title=change.title,
                new_description=change.description,
                new_location=change.location,
            )
            for change in repeats.changes
        ],
    )


def keep_going(db: Session, event: Event) -> None:
    """Who goes to a meeting every time chose its title, so a date about to get another one is added for them by itself."""
    db.execute(
        insert(UserSavedEvent)
        .from_select(
            ["user_id", "saved_at", "event_id"],
            select(
                GoingTitle.user_id, GoingTitle.saved_at, literal(event.id, BigInteger)
            ).where(GoingTitle.org_id == event.org_id, GoingTitle.title == event.title),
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
