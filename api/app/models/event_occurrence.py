"""The dates of events. Each is stored, so that the calendar can look them up by day."""

from collections import defaultdict
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone
from itertools import takewhile
from typing import NamedTuple
from zoneinfo import ZoneInfo

from sqlalchemy import insert, or_, select
from sqlalchemy.orm import selectinload

from app.models.cancellation import cancel
from app.models.enums import RecurrenceType
from app.models.going import EVERY_TIME, day_of
from app.models.models import (
    Cancellation,
    Event,
    EventOccurrence,
    GoingDate,
    RecurrenceRule,
    UserSavedEvent,
)
from app.models.recurrence_rule import get_rrule_from_db_rule
from app.models.schedule_sections import CLASS_SOURCES

# How far ahead the dates of a repeating event are stored.
HORIZON = timedelta(days=180)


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
) -> Changes:
    """Store the dates of these events again, after they changed.

    Whoever wanted to go to a date still does when it moves, and keeps it as canceled when it is gone. `message` is what the host says about that. `known`: the new start of an old one, where only the caller can tell.
    """
    ids = list(event_ids)
    db.flush()
    events = (
        db.query(Event)
        .options(
            *(
                selectinload(Event.recurrence_rules).selectinload(dates)
                for dates in (
                    RecurrenceRule.recurrence_exdates,
                    RecurrenceRule.recurrence_rdates,
                    RecurrenceRule.event_overrides,
                )
            )
        )
        .filter(Event.id.in_(ids))
        .populate_existing()
        .all()
    )
    now = datetime.now(timezone.utc)
    rows = {event.id: occurrences_of(event, now) for event in events}
    changes = _follow_people(db, events, rows, now, message, known or {})
    db.query(EventOccurrence).filter(EventOccurrence.event_id.in_(ids)).delete(
        synchronize_session=False
    )
    if stored := [row for dates in rows.values() for row in dates]:
        db.execute(insert(EventOccurrence), stored)
    for event in events:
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
    told = answers.keys() | every_time.keys()
    if not told:
        return changes
    before = defaultdict(list)
    for date_ in (
        db.query(EventOccurrence)
        .filter(EventOccurrence.event_id.in_(told))
        .order_by(EventOccurrence.start_datetime)
    ):
        before[date_.event_id].append(date_)

    for event in events:
        old, new = before[event.id], rows[event.id]
        if not old or not new:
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
        if event.source_url not in CLASS_SOURCES:
            for date_ in pairs.gone:
                if date_.end_datetime > now:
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
        _move_answers(db, event, old, new, pairs, answers[event.id])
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
            for answer in answers:
                if days.get(answer.day) == day:
                    _set_day(db, answer, day)
                else:
                    db.delete(answer)
        return
    if repeated:
        for answer in answers:
            _set_day(db, answer, days.get(answer.day, answer.day))
        return
    day = next(iter(days.values()))
    said = {answer.user_id for answer in answers}
    for answer in answers:
        _set_day(db, answer, day)
    for saved in db.query(UserSavedEvent).filter_by(event_id=event.id):
        if saved.user_id not in said:
            db.add(
                GoingDate(
                    user_id=saved.user_id,
                    event_id=event.id,
                    day=day,
                    going=True,
                    answered_at=saved.saved_at,
                )
            )
        db.delete(saved)


def _moved(old: set[date], new: set[date]) -> dict[date, date]:
    """{day: the one it moved to}. A meeting moves within its week, to the nearest day that is new."""
    left, places = {}, new - old
    for day in sorted(old - new):
        near = [other for other in places if abs((other - day).days) < 7]
        if near:
            left[day] = min(near, key=lambda other: (abs((other - day).days), other))
            places.discard(left[day])
    return left


def _set_day(db, answer: GoingDate, day: date) -> None:
    """In place of the row, because the day is in its key and others move at the same time."""
    if answer.day == day:
        return
    db.delete(answer)
    db.flush()
    db.merge(
        GoingDate(
            user_id=answer.user_id,
            event_id=answer.event_id,
            day=day,
            going=answer.going,
            answered_at=answer.answered_at,
        )
    )


def occurrences_of(event: Event, now: datetime) -> list[dict]:
    """The columns of each date."""
    if not event.recurrence_rules:
        return [_row(event, event.start_datetime, event.end_datetime, "ONETIME")]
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
    skip = {left.exdate for left in rule.recurrence_exdates}
    changes = {change.recurrence_date: change for change in rule.event_overrides}

    rows = []
    for start in sorted({*dates, *extra} - skip):
        # An hour longer on the clock, also on the night that the clocks change.
        row = _row(event, start, start + duration, "RECURRING")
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


def _row(event: Event, start: datetime, end: datetime, recurrence: str) -> dict:
    return {
        "event_id": event.id,
        "org_id": event.org_id,
        "category_id": event.category_id,
        "title": event.title,
        "start_datetime": start,
        "end_datetime": end,
        "moved_from": None,
        "moved_message": None,
        "event_saved_at": event.last_updated_at,
        "recurrence": recurrence,
        "is_all_day": event.is_all_day,
        "user_edited": event.user_edited,
        "description": event.description,
        "location": event.location,
        "source_url": event.source_url,
    }


def extend_occurrences(db) -> None:
    """Add the dates that have come within the HORIZON to events that repeat for longer than that."""
    rules = db.query(RecurrenceRule.event_id).filter(
        RecurrenceRule.count.is_(None),
        or_(
            RecurrenceRule.until.is_(None),
            RecurrenceRule.until > RecurrenceRule.last_generated_at + HORIZON,
        ),
        RecurrenceRule.last_generated_at
        < datetime.now(timezone.utc) - timedelta(days=7),
    )
    build_occurrences(db, [event_id for (event_id,) in rules])
