"""Storing the dates of events, and what people said about those that change."""

from collections import defaultdict
from collections.abc import Iterable, Mapping
from datetime import date, datetime, timedelta, timezone
from itertools import takewhile
from typing import NamedTuple
from zoneinfo import ZoneInfo

from sqlalchemy import insert, or_, select
from sqlalchemy.orm import selectinload

from app.models.cancellation import cancel, keep_pictures
from app.models.dates import class_times, date_row
from app.models.enums import RecurrenceType
from app.models.goes_on import copy_of
from app.models.going import EVERY_TIME, day_of
from app.models.models import (
    Cancellation,
    CheckIn,
    Event,
    EventOccurrence,
    GoingDate,
    RecurrenceRule,
    UserSavedEvent,
)
from app.models.recurrence_rule import get_rrule_from_db_rule

# How far ahead the dates of a repeating event are stored.
HORIZON = timedelta(days=180)


# What says when an event is, in as few queries as there are tables.
WITH_RULES = tuple(
    selectinload(Event.recurrence_rules).selectinload(dates)
    for dates in (
        RecurrenceRule.recurrence_exdates,
        RecurrenceRule.recurrence_rdates,
        RecurrenceRule.event_overrides,
    )
)


class Move(NamedTuple):
    """A date that is at another time or place now."""

    event_id: int
    was: datetime
    was_end: datetime
    was_place: str
    start: datetime
    place: str


class Changes(NamedTuple):
    """What became of the dates that someone wanted to go to."""

    moves: list[Move]
    canceled: list[Cancellation]


class _Pairs(NamedTuple):
    """Which of the new dates of an event each of the old ones is."""

    stay: list[tuple[EventOccurrence, dict]]
    move: list[tuple[EventOccurrence, dict]]
    gone: list[EventOccurrence]


def build_occurrences(
    db,
    event_ids: Iterable[int],
    message: str | None = None,
    known: dict[datetime, datetime] | None = None,
    class_dates: Iterable[EventOccurrence] = (),
) -> Changes:
    """Store the dates of these events again, after they changed.

    Whoever wanted to go to a date still does when it moves, and keeps it as canceled when it is gone. `message` is what the host says about that. `known`: the new start of an old one, where only the caller can tell. `class_dates`: those that the classes among them had, since only their events say so.
    """
    ids = list(event_ids)
    db.flush()
    events = (
        db.query(Event)
        .options(*WITH_RULES)
        .filter(Event.id.in_(ids))
        # A host and an import can both be at it, and the last one would write the dates of what it read before.
        .order_by(Event.id)
        .with_for_update(of=Event)
        .populate_existing()
        .all()
    )
    now = datetime.now(timezone.utc)
    rows = {event.id: occurrences_of(event, now) for event in events}
    changes = _follow_people(db, events, rows, now, message, known or {}, class_dates)
    db.query(EventOccurrence).filter(EventOccurrence.event_id.in_(ids)).delete(
        synchronize_session=False
    )
    stored = [
        row
        for event in events
        for row in rows[event.id]
        if not event.is_class or row["moved_from"]
    ]
    if stored:
        db.execute(insert(EventOccurrence), stored)
    for event in events:
        # Goes with the column.
        event.signup_closes = event.closes_for(event.start_datetime)
        for rule in event.recurrence_rules:
            rule.last_generated_at = now
    db.flush()
    return changes


def _follow_people(
    db,
    events: list[Event],
    rows: dict[int, list[dict]],
    now: datetime,
    message: str | None,
    known: dict[datetime, datetime],
    class_dates: Iterable[EventOccurrence],
) -> Changes:
    changes = Changes([], [])
    ids = [event.id for event in events]
    answers, every_time = defaultdict(list), defaultdict(set)
    for answer in db.query(GoingDate).filter(GoingDate.event_id.in_(ids)):
        answers[answer.event_id].append(answer)
    for user_id, event_id in db.execute(
        select(EVERY_TIME.c.user_id, EVERY_TIME.c.event_id).where(
            EVERY_TIME.c.event_id.in_(ids)
        )
    ):
        every_time[event_id].add(user_id)
    here = defaultdict(list)
    for row in db.query(CheckIn).filter(CheckIn.event_id.in_(ids)):
        here[row.event_id].append(row)
    told = answers.keys() | every_time.keys() | here.keys()
    if not told:
        return changes
    before = defaultdict(list)
    stored = (
        db.query(EventOccurrence)
        .join(EventOccurrence.event)
        .filter(Event.id.in_(told), ~Event.is_class)
        .order_by(EventOccurrence.start_datetime)
    )
    for date_ in (*class_dates, *stored):
        before[date_.event_id].append(date_)

    for event in events:
        old, new = before[event.id], rows[event.id]
        if not old:
            continue
        zone = event.event_timezone
        pairs = _pair(old, new, zone, known)
        _mark_moved(pairs, now, message, is_one=bool(known))
        changes.moves.extend(
            Move(
                event.id,
                date_.start_datetime,
                date_.end_datetime,
                date_.location,
                row["start_datetime"],
                row["location"],
            )
            for date_, row in (*pairs.stay, *pairs.move)
            if row["start_datetime"] >= now
            and (row["start_datetime"], row["location"])
            != (date_.start_datetime, date_.location)
        )
        # Those who go to one week of another section still have their own.
        if not event.is_class:
            for date_ in pairs.gone:
                if date_.over_at > now:
                    on_day = {
                        answer.user_id: answer.going
                        for answer in answers[event.id]
                        if answer.day == day_of(date_.start_datetime, zone)
                    }
                    people = sorted(every_time[event.id] | on_day.keys())
                    people = [id_ for id_ in people if on_day.get(id_, True)]
                    changes.canceled.extend(cancel(db, date_, people, message))
            # A date that is there again is not canceled.
            again = {row["start_datetime"] for row in new} - {
                date_.start_datetime for date_ in old
            }
            db.query(Cancellation).filter(
                Cancellation.event_id == event.id,
                Cancellation.start_datetime.in_(again),
            ).delete(synchronize_session=False)
        if new:
            _move_answers(db, event, old, new, pairs, answers[event.id])
            _move_check_ins(db, zone, pairs, here[event.id], now)
    keep_pictures(db, changes.canceled)
    db.flush()
    return changes


def _pair(
    old: list[EventOccurrence],
    new: list[dict],
    zone: str,
    known: dict[datetime, datetime],
) -> _Pairs:
    """A date is the one at the same time, or else the one on the day that it moved to."""
    at = {row["start_datetime"]: row for row in new}
    pairs = _Pairs([], [], [])
    for date_ in old:
        if date_.start_datetime in at:
            pairs.stay.append((date_, at[date_.start_datetime]))
    left = [date_ for date_ in old if date_.start_datetime not in at]
    starts = {date_.start_datetime for date_ in old}
    fresh = [row for row in new if row["start_datetime"] not in starts]

    old_days = {day_of(date_.start_datetime, zone) for date_ in old}
    new_days = {day_of(start, zone) for start in at}
    moved = _moved(old_days, new_days)
    for date_ in left:
        day = day_of(date_.start_datetime, zone)
        found = None
        if start := known.get(date_.start_datetime):
            found = at.get(start)
        elif len(old) == 1 and (len(new) == 1 or day not in moved.keys() | new_days):
            # It is the only one there was, on whatever day.
            found = fresh[0] if fresh else None
        else:
            day = moved.get(day, day)
            found = next(
                (r for r in fresh if day_of(r["start_datetime"], zone) == day), None
            )
        if found in fresh:
            fresh.remove(found)
            pairs.move.append((date_, found))
        else:
            pairs.gone.append(date_)
    return pairs


def _mark_moved(
    pairs: _Pairs, now: datetime, message: str | None, is_one: bool
) -> None:
    """Says of the next dates when they would have been. A host who only corrects a new event has told nobody yet."""
    soon = now + timedelta(days=14)
    is_one = is_one or not pairs.stay and not pairs.gone and len(pairs.move) == 1
    for date_, row in pairs.stay:
        row["moved_from"] = date_.moved_from
        row["moved_message"] = date_.moved_message
    for date_, row in pairs.move:
        start = row["start_datetime"]
        first = date_.moved_from or date_.start_datetime
        # Back where it was is not moved.
        if first != start >= now and (is_one or start < soon):
            row["moved_from"] = first
            row["moved_message"] = message or date_.moved_message


def move_to_clock(db, event: Event, zone: str) -> None:
    """Call it before the event gets another timezone: the days of the answers are on its clock."""
    days = {
        day_of(date_.start_datetime, event.event_timezone): day_of(
            date_.start_datetime, zone
        )
        for date_ in event.event_occurrences
    }
    for table in (GoingDate, CheckIn):
        rows = db.query(table).filter_by(event_id=event.id)
        _set_days(db, {row: days.get(row.day, row.day) for row in rows})


def _move_answers(
    db,
    event: Event,
    old: list[EventOccurrence],
    new: list[dict],
    pairs: _Pairs,
    answers: list[GoingDate],
) -> None:
    """Who goes to a date, or skips it, still does when it moves to another day, and when the event starts or stops to repeat."""
    zone = event.event_timezone
    days = {
        day_of(date_.start_datetime, zone): day_of(row["start_datetime"], zone)
        for date_, row in (*pairs.move, *pairs.stay)
    }
    repeated = old[0].recurrence is not RecurrenceType.ONETIME
    if not event.recurrence_rules:
        # What was said about an event with one date is true on any day.
        if repeated:
            [day] = {day_of(row["start_datetime"], zone) for row in new}
            _set_days(db, {a: day if days.get(a.day) == day else None for a in answers})
        return
    if repeated:
        # An answer about a date that was canceled is there in case that comes back, but not for another one that moves there.
        moved = {new_day for day, new_day in days.items() if day != new_day}
        _set_days(
            db,
            {a: days.get(a.day, None if a.day in moved else a.day) for a in answers},
        )
        return
    go_only_on(db, event, next(iter(days.values())), answers)


def go_only_on(db, event: Event, day: date, answers: list[GoingDate]) -> None:
    """Who said yes to an event with one date goes to a series on this day, and not every time. `answers`: all of the event."""
    said = {answer.user_id for answer in answers}
    _set_days(db, dict.fromkeys(answers, day))
    for saved in db.query(UserSavedEvent).filter_by(event_id=event.id):
        if saved.user_id not in said:
            db.add(
                GoingDate(
                    user_id=saved.user_id,
                    event_id=event.id,
                    day=day,
                    going=True,
                    answered_at=saved.saved_at,
                    answers=saved.answers,
                )
            )
        db.delete(saved)
    db.flush()


def _move_check_ins(
    db, zone: str, pairs: _Pairs, here: list[CheckIn], now: datetime
) -> None:
    """Who was there still was when a host corrects the day. But nobody was at a date that is still to come on another one."""
    days = {}
    for date_, row in (*pairs.move, *pairs.stay):
        day, new_day = (
            day_of(start, zone)
            for start in (date_.start_datetime, row["start_datetime"])
        )
        is_coming = day != new_day and row["end_datetime"] > now
        days[day] = None if is_coming else new_day
    taken = set(days.values())
    _set_days(db, {r: days.get(r.day, None if r.day in taken else r.day) for r in here})


def _moved(old: set[date], new: set[date]) -> dict[date, date]:
    """{day: the one it moved to}. A meeting moves within its week, to the nearest day that is new."""
    left, places = {}, new - old
    for day in sorted(old - new):
        near = [other for other in places if abs((other - day).days) < 7]
        if near:
            left[day] = min(near, key=lambda other: (abs((other - day).days), other))
            places.discard(left[day])
    return left


def _set_days(db, days: Mapping[GoingDate | CheckIn, date | None]) -> None:
    """The new day of each answer or check-in, or None if it is about nothing any more. All leave their day first, because it is in the key and they can trade places."""
    changed = {row: day for row, day in days.items() if row.day != day}
    for row in changed:
        db.delete(row)
    db.flush()
    db.add_all(copy_of(row, day=day) for row, day in changed.items() if day)
    db.flush()


def occurrences_of(event: Event, now: datetime) -> list[dict]:
    """The columns of each date."""
    if event.is_class:
        return [date_row(event, *times) for times in class_times(event)]
    if not event.recurrence_rules:
        return [date_row(event, event.start_datetime, event.end_datetime)]
    return [row for _, row in dates_in_rule(event, now)]


def dates_in_rule(event: Event, now: datetime) -> list[tuple[datetime, dict]]:
    """The columns of each date of an event that repeats, with when it would be if it was like the others."""
    rule = event.recurrence_rules[0]
    limit = now + HORIZON
    # Some calendars end an event before it starts.
    duration = max(event.end_datetime - event.start_datetime, timedelta(0))

    dates = get_rrule_from_db_rule(rule, ZoneInfo(event.event_timezone))
    extra = (added.rdate for added in rule.recurrence_rdates)
    if not rule.count:
        dates = takewhile(lambda day: day <= limit, dates)
        extra = (day for day in extra if day <= limit)
    # In UTC only from here on, because an hour that the clock has twice is not equal to anything in another timezone.
    utc = timezone.utc
    ends = {day.astimezone(utc): day + duration for day in (*extra, *dates)}
    skip = {left.exdate for left in rule.recurrence_exdates}
    changes = {change.recurrence_date: change for change in rule.event_overrides}

    rows = []
    for start in sorted(ends.keys() - skip):
        # An hour longer on the clock, also on the night that the clocks change.
        row = date_row(event, start, ends[start].astimezone(utc))
        if change := changes.get(start):
            row["start_datetime"] = change.new_start or start
            row["end_datetime"] = change.new_end or row["start_datetime"] + duration
            row["title"] = change.new_title or event.title
            # Empty is a change too.
            if change.new_description is not None:
                row["description"] = change.new_description
            if change.new_location is not None:
                row["location"] = change.new_location
        rows.append((start, row))
    return rows


def extend_occurrences(db) -> None:
    """Add the dates that have come within the HORIZON to events that repeat for longer than that."""
    rules = db.query(RecurrenceRule.event_id).filter(
        RecurrenceRule.event.has(~Event.is_class),
        RecurrenceRule.count.is_(None),
        or_(
            RecurrenceRule.until.is_(None),
            RecurrenceRule.until > RecurrenceRule.last_generated_at + HORIZON,
        ),
        RecurrenceRule.last_generated_at
        < datetime.now(timezone.utc) - timedelta(days=7),
    )
    build_occurrences(db, [event_id for (event_id,) in rules])
