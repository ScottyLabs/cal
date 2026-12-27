"""The dates of events. Those of classes and final exams follow from the event and its rule, so they are worked out here. All others are stored, because each of them can be changed."""

from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnExpressionArgument, and_, or_, select, true
from sqlalchemy.orm import Session, contains_eager, joinedload
from sqlalchemy.orm.attributes import set_committed_value

from app.models.enums import RecurrenceType
from app.models.hosts import with_second
from app.models.models import Event, EventHost, EventOccurrence, RecurrenceRule

DAY = timedelta(days=1)
WEEKDAYS = ("MO", "TU", "WE", "TH", "FR", "SA", "SU")


def class_times(
    event: Event, first: datetime | None = None, last: datetime | None = None
) -> Iterator[tuple[datetime, datetime]]:
    """When a class starts and ends, each time that it is on between `first` and `last`. Every class is weekly and has a last day. A final exam is once."""
    # On the clock of its campus, so that the next day is at the same time also when the clocks change.
    start = event.start_datetime.astimezone(ZoneInfo(event.event_timezone))
    length = event.end_datetime - event.start_datetime
    until, days, skipped = start, list(WEEKDAYS), set()
    for rule in event.recurrence_rules:
        until, days = rule.until or start, rule.by_day or []
        skipped = {date.exdate for date in rule.recurrence_exdates}
    if first:
        start += max(0, (first - start).days) * DAY
    while start <= until and (not last or start < last):
        end = start + length
        if (
            WEEKDAYS[start.weekday()] in days
            and start not in skipped
            and (not first or end > first)
        ):
            yield start.astimezone(timezone.utc), end.astimezone(timezone.utc)
        start += DAY


def date_row(
    event: Event, start: datetime, end: datetime, moved_from: datetime | None = None
) -> dict[str, Any]:
    """The columns of one date."""
    repeats = bool(event.recurrence_rules)
    return {
        "event_id": event.id,
        "org_id": event.org_id,
        "category_id": event.category_id,
        "title": event.title,
        "start_datetime": start,
        "end_datetime": end,
        "moved_from": moved_from,
        "moved_message": None,
        "event_saved_at": event.last_updated_at,
        "recurrence": RecurrenceType.RECURRING if repeats else RecurrenceType.ONETIME,
        "is_all_day": event.is_all_day,
        "user_edited": event.user_edited,
        "description": event.description,
        "location": event.location,
        "source_url": event.source_url,
    }


def dates_of(
    db: Session,
    *which: ColumnExpressionArgument[bool],
    first: datetime | None = None,
    last: datetime | None = None,
) -> list[EventOccurrence]:
    """The dates of these events, or only those that are on between `first` and `last`, the soonest first. Each has its event, with its hosts and its rule. `which` can ask about Event, and about its hosts as in with_second()."""
    during: ColumnExpressionArgument[bool] = true()
    in_term: list[ColumnExpressionArgument[bool]] = [Event.is_class]
    if first:
        during = EventOccurrence.end_datetime > first
        in_term.append(
            or_(RecurrenceRule.until.is_(None), RecurrenceRule.until > first)
        )
    if first and last:
        during = EventOccurrence.is_on(first, last)
        in_term.append(Event.start_datetime < last)
    # A class that moved has a row for each date that says so. Those without that are from before classes were worked out.
    is_stored = or_(~Event.is_class, EventOccurrence.moved_from.isnot(None))
    # Found first, or the database goes through the dates of every event on campus: it does not put so many joins in order.
    found_first = (
        with_second(select(Event.id).join(Event.org))
        .where(*which)
        .cte("found")
        .prefix_with("MATERIALIZED")
    )
    query = (
        with_second(
            select(Event, EventOccurrence)
            .select_from(found_first)
            .join(Event, Event.id == found_first.c.id)
            .join(Event.org)
        )
        .outerjoin(Event.recurrence_rules)
        .outerjoin(
            EventOccurrence,
            and_(EventOccurrence.event_id == Event.id, during, is_stored),
        )
        .where(or_(EventOccurrence.id.isnot(None), and_(*in_term)))
        .options(
            contains_eager(Event.org),
            joinedload(Event.second).joinedload(EventHost.org),
            contains_eager(Event.recurrence_rules).joinedload(
                RecurrenceRule.recurrence_exdates
            ),
        )
    )
    found = db.execute(query).unique().all()
    events = {event.id: event for event, _ in found}
    stored = [date_ for _, date_ in found if date_]
    moved = {
        (date_.event_id, date_.start_datetime): date_.moved_from for date_ in stored
    }
    dates = [date_ for date_ in stored if not events[date_.event_id].is_class]
    for date_ in dates:
        set_committed_value(date_, "event", events[date_.event_id])
    for event in events.values():
        if not event.is_class:
            continue
        for start, end in class_times(event, first, last):
            date_ = EventOccurrence()
            row = date_row(event, start, end, moved.get((event.id, start)))
            # There can be thousands, and setting one column after the other is much slower.
            date_.__dict__.update(row, event=event)
            dates.append(date_)
    return sorted(dates, key=lambda date_: (date_.start_datetime, date_.event_id))
