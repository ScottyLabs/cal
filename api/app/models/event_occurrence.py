"""The dates of events. Each is stored, so that the calendar can look them up by day."""

from collections import defaultdict
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone
from itertools import takewhile
from typing import NamedTuple
from zoneinfo import ZoneInfo

from sqlalchemy import insert, or_
from sqlalchemy.orm import selectinload

from app.models.enums import RecurrenceType
from app.models.going import anyone_goes, day_of
from app.models.models import (
    Event,
    EventOccurrence,
    GoingDate,
    RecurrenceRule,
    UserSavedEvent,
)
from app.models.recurrence_rule import get_rrule_from_db_rule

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


def build_occurrences(db, event_ids: Iterable[int]) -> list[Move]:
    """Store the dates of these events again, after they changed. Gives those that moved while someone wanted to go."""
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
    rows = [row for event in events for row in occurrences_of(event, now)]
    _move_answers(db, events, rows)
    moves = _mark_moved(db, events, rows, now)
    db.query(EventOccurrence).filter(EventOccurrence.event_id.in_(ids)).delete(
        synchronize_session=False
    )
    if rows:
        db.execute(insert(EventOccurrence), rows)
    for event in events:
        for rule in event.recurrence_rules:
            rule.last_generated_at = now
    db.flush()
    return moves


def _move_answers(db, events: list[Event], rows: list[dict]) -> None:
    """Who goes to a date, or skips it, still does when it moves to another day, and when the event starts or stops to repeat."""
    ids = [event.id for event in events]
    answers = defaultdict(list)
    for answer in db.query(GoingDate).filter(GoingDate.event_id.in_(ids)):
        answers[answer.event_id].append(answer)
    whole = defaultdict(list)
    for saved in db.query(UserSavedEvent).filter(UserSavedEvent.event_id.in_(ids)):
        whole[saved.event_id].append(saved)
    told = answers.keys() | whole.keys()
    if not told:
        return
    before, after = defaultdict(set), defaultdict(set)
    repeated = set()
    zones = {event.id: event.event_timezone for event in events}
    for id_, start, recurrence in db.query(
        EventOccurrence.event_id,
        EventOccurrence.start_datetime,
        EventOccurrence.recurrence,
    ).filter(EventOccurrence.event_id.in_(told)):
        before[id_].add(day_of(start, zones[id_]))
        if recurrence is not RecurrenceType.ONETIME:
            repeated.add(id_)
    for row in rows:
        id_ = row["event_id"]
        if id_ in told:
            after[id_].add(day_of(row["start_datetime"], zones[id_]))

    for event in events:
        old, new = before[event.id], after[event.id]
        if event.id not in told or not old or not new:
            continue
        if not event.recurrence_rules:
            # What was said about an event with one date is true on any day.
            if event.id in repeated:
                for answer in answers[event.id]:
                    if answer.day not in new:
                        db.delete(answer)
            continue
        days = _moved(old, new)
        if event.id not in repeated:
            [day] = old
            day = days.get(day, day if day in new else min(new))
            said = {answer.user_id for answer in answers[event.id]}
            for answer in answers[event.id]:
                _set_day(db, answer, day)
            for saved in whole[event.id]:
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
            continue
        for answer in answers[event.id]:
            if day := days.get(answer.day):
                _set_day(db, answer, day)
    db.flush()


def _mark_moved(db, events: list[Event], rows: list[dict], now: datetime) -> list[Move]:
    """Says of the next dates when they would have been, where someone wanted to go. A host who only corrects a new event has told nobody yet."""
    soon = now + timedelta(days=14)
    before = defaultdict(list)
    ids = [event.id for event in events]
    for date_ in db.query(EventOccurrence).filter(EventOccurrence.event_id.in_(ids)):
        before[date_.event_id].append(date_)
    told = {event.id for event in events if before[event.id] and anyone_goes(db, event)}
    after = defaultdict(list)
    for row in rows:
        if row["event_id"] in told:
            after[row["event_id"]].append(row)
    moves = []

    def move(old: EventOccurrence, row: dict) -> None:
        moves.append(
            Move(
                old.event_id,
                old.start_datetime,
                old.end_datetime,
                old.location,
                row["start_datetime"],
                row["location"],
            )
        )

    for id_, dates in after.items():
        stays = {date_.start_datetime: date_ for date_ in before[id_]}
        starts = {row["start_datetime"] for row in dates}
        left = [date_ for date_ in before[id_] if date_.start_datetime not in starts]
        for row in dates:
            start = row["start_datetime"]
            if start in stays:
                row["moved_from"] = stays[start].moved_from
                if stays[start].location != row["location"]:
                    move(stays[start], row)
                continue
            if start < now:
                continue
            is_once = len(before[id_]) == 1 and len(dates) == 1
            near = [
                date_
                for date_ in left
                if is_once or abs(date_.start_datetime - start) < timedelta(days=4)
            ]
            if near:
                old = min(near, key=lambda d: abs(d.start_datetime - start))
                left.remove(old)
                move(old, row)
                first = old.moved_from or old.start_datetime
                # Back where it was is not moved.
                if first != start and (is_once or start < soon):
                    row["moved_from"] = first
    return moves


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
        rows.append(row)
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
