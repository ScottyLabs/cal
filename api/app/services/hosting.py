"""Adding, changing and canceling an event, for the people who run it: all of it, one date, or one and all later ones. Whoever goes hears of it."""

from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from flask import abort
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models.cancellation import remember_canceled
from app.models.days_off import keep_days_off, skip_days_off, skips_days_off
from app.models.event_dates import (
    OF_ONE_DATE,
    Shift,
    as_of,
    change_date,
    end_before,
    set_change,
    skip_date,
    split,
    stop_before,
    take_change,
    usual_start,
)
from app.models.event_occurrence import Changes, build_occurrences, move_to_clock
from app.models.goes_on import ONLY_HERE, family, whole_series
from app.models.going import (
    anyone_goes,
    day_of,
    go_as_host,
)
from app.models.limits import count_action
from app.models.models import (
    Cancellation,
    Category,
    Event,
    EventOccurrence,
    Organization,
    RecurrenceRule,
)
from app.models.organization import default_category_id, own_host
from app.models.questions import forget_said
from app.models.recurrence_rule import (
    is_on_pattern,
    move_recurrence,
    save_recurrence_rule,
)
from app.services.event_fields import (
    OF_DATES,
    PATTERN,
    changed_fields,
    check_event,
    check_first_date,
    check_repeats,
)
from app.services.import_blocks import block_import
from app.services.save_events import keep_going, take_over
from app.services.updates import quote_of, tell_canceled, tell_changes, tell_spots
from app.utils.auth import (
    can_edit_category,
    is_org_member,
    me,
    runs_category,
)
from app.utils.date import (
    infer_semester_from_datetime,
)

# A date, and whether a change is only for that one or for all later ones too.
Dates = tuple[EventOccurrence, bool]


def add_event(
    db, host: Organization, fields: dict[str, Any], repeats: dict | None = None
) -> Event:
    """A new event with its dates. `fields`: from checked(), with the category."""
    if host.type == "PERSON":
        count_action(db, "event")
    event = Event(
        **fields,
        org_id=host.id,
        semester=infer_semester_from_datetime(fields["start_datetime"]),
        user_edited=[me().id],
    )
    check_event(event)
    db.add(event)
    _flush(db)
    if repeats:
        _save_repeats(db, event, RecurrenceRule(event_id=event.id), repeats)
        if repeats.get("skips_days_off"):
            skip_days_off(db, event)
    _build_dates(db, [event])
    take_over(db, host.id, Event.id == event.id)
    return event


def change_event(
    db, event: Event, dates: Dates | None, data: dict, message: str | None
) -> Event:
    """`data`: as in PATCH /events/ID. Gives the event, or the series that goes on from that date."""
    known, spots, changed, gone = None, event.spots, [event], []
    parts = _move_host(db, event, data) if "org_id" in data else []

    if dates:
        shown, only = dates
        fields = changed_fields(data, as_of(event, shown))
        # Someone who moves the end meant this start.
        if fields.keys() & {"start_datetime", "end_datetime"}:
            fields = {
                "start_datetime": shown.start_datetime,
                "end_datetime": shown.end_datetime,
                **fields,
            }
        if only:
            known = _change_one(db, event, shown, fields, data)
        elif "repeats" in data or fields.keys() & OF_DATES:
            # Both of them are no longer as they were imported.
            _mark_edited(event)
            changed = _change_later(db, event, shown, fields, data)
            event = changed[0]
            if "repeats" in data and not data["repeats"]:
                gone = family(db, event)[1:]
        else:
            _change_all(db, event, fields, data)
    else:
        fields = changed_fields(data, event.as_dict())
        _change_all(db, event, fields, data)

    for each in changed:
        # An import leaves alone what a person has edited.
        is_own = each.source_url is None and each.calendar_source_id is None
        if is_own or fields.keys() - ONLY_HERE or "repeats" in data:
            _mark_edited(each)
        each.last_updated_at = datetime.now(timezone.utc)
    changes = _build_dates(db, list({*changed, *parts}), message, known)
    changes.canceled.extend(_delete(db, gone, message))
    ids = [each.id for each in changed]
    tell_changes(db, ids, changes, me(), message)
    take_over(db, event.org_id, Event.id.in_(ids))
    if event.spots != spots:
        tell_spots(db, event, spots, me())
    return event


def cancel_event(db, event: Event, dates: Dates | None, message: str | None) -> None:
    quote = quote_of(db, event, me(), message)
    gone, canceled = [event], []
    if dates:
        shown, only = dates
        if not only:
            gone = family(db, event)
        if (skip_date if only else end_before)(db, event, shown):
            gone.remove(event)
            _mark_edited(event)
            event.last_updated_at = datetime.now(timezone.utc)
            _flush(db)
            canceled += build_occurrences(db, [event.id], message).canceled
    canceled += _delete(db, gone, message)
    tell_canceled(db, canceled, me(), quote)


def can_move_host(db, event: Event) -> bool:
    """Whether the caller can give it to another host: someone who runs the first one, for an event that was added here, before anyone goes to any of its dates."""
    return (
        runs_category(db, event.org_id, event.category_id)
        and event.source_url is None
        and event.calendar_source_id is None
        and not any(anyone_goes(db, each) for each in whole_series(db, event))
    )


def _move_host(db, event: Event, data: dict) -> list[Event]:
    """Gives all that has other dates now."""
    if data["org_id"] is not None and str(data["org_id"]) == str(event.org_id):
        return []
    if not runs_category(db, event.org_id, event.category_id):
        abort(403)
    host = {name: data.pop(name, None) for name in ("org_id", "category_id")}
    org_id, category_id = where(db, {**host, "title": event.title})
    if org_id == event.org_id:
        return []
    if not can_move_host(db, event):
        abort(409, "People are going, so the host can't change")
    parts = whole_series(db, event)
    if any(part.second and part.second.org_id == org_id for part in parts):
        abort(409, "This host is the co-host already")
    host_org = db.get_one(Organization, org_id)
    if host_org.type == "PERSON":
        count_action(db, "event")
    for part in parts:
        part.org_id, part.category_id = org_id, category_id
        if host_org.type != "PERSON":
            go_as_host(db, me().id, part)
    _flush(db)
    for part in parts:
        db.expire(part, ["org"])
    return parts


def _delete(db, events: list[Event], message: str | None) -> list[Cancellation]:
    canceled = remember_canceled(db, [event.id for event in events], message)
    for event in events:
        others = any(
            row.event_id == event.id and row.user_id != me().id for row in canceled
        )
        block_import(db, event, was_canceled=others)
    # The database deletes everything about them.
    db.query(Event).filter(Event.id.in_([event.id for event in events])).delete()
    return canceled


def _mark_edited(event: Event) -> None:
    event.user_edited = sorted({*(event.user_edited or []), me().id})


def _change_one(
    db, event: Event, shown: EventOccurrence, fields: dict[str, Any], data: dict
) -> dict[datetime, datetime]:
    """Gives where the date is now."""
    if "repeats" in data or fields.keys() - OF_ONE_DATE:
        abort(400, "Only the name, time, location and description can differ by date")
    start = fields.get("start_datetime", shown.start_datetime)
    if fields.get("end_datetime", shown.end_datetime) < start:
        abort(400, "end_datetime is before start_datetime")
    zone = event.event_timezone
    if any(
        date_.id != shown.id
        and day_of(date_.start_datetime, zone) == day_of(start, zone)
        for date_ in event.event_occurrences
    ):
        abort(409, "The event is already on that day")
    return {shown.start_datetime: change_date(db, event, shown, fields)}


def _change_later(
    db, event: Event, shown: EventOccurrence, fields: dict[str, Any], data: dict
) -> list[Event]:
    """Changes this date and all later ones, also those that are a series of their own since an earlier change. Gives those series, first the one that goes on from this date."""
    usual, shift = usual_start(event, shown), Shift.between(event, shown, fields)
    event = split(db, event, shown)
    texts = take_change(db, event, usual)
    changed = family(db, event)
    if "repeats" in data:
        # The new pattern begins with this date, wherever it was, and ends where another series goes on.
        here = {"start_datetime": shift.start, "end_datetime": shift.end}
        _change_all(db, event, fields | here, data)
        if data["repeats"] and changed[1:]:
            stop_before(event, changed[1].start_datetime)
        changed, usual = [event], shift.start
    else:
        for each in changed:
            theirs = {name: fields[name] for name in fields.keys() & OF_DATES}
            if "start_datetime" in fields:
                theirs |= shift.of(each, each.start_datetime)
            _change_all(db, each, {**(fields if each is event else {}), **theirs}, {})
        usual = event.start_datetime
    if event.recurrence_rules:
        own = {name: text for name, text in texts.items() if name not in fields}
        set_change(db, event, usual, own, shift.start, shift.end)
    return changed


def _change_all(db, event: Event, fields: dict[str, Any], data: dict) -> None:
    before = event.as_dict()
    skips = bool(event.recurrence_rules) and skips_days_off(event)
    if "category_id" in fields:
        check_category(db, event.org_id, fields["category_id"])
    if fields.get("guest_list") and anyone_goes(db, event):
        abort(409, "People already go, and were not told of a guest list")
    if not event.recurrence_rules and (
        "title" in fields
        or fields.get("guest_list")
        or fields.get("is_listed") is False
        or data.get("repeats")
    ):
        keep_going(db, event)
    if "event_timezone" in fields:
        move_to_clock(db, event, fields["event_timezone"])
    for name, value in fields.items():
        setattr(event, name, value)
    if "is_listed" in fields:
        # Whoever hides it means all of its dates, and one link is for all of them.
        for other in whole_series(db, event):
            other.is_listed, other.link_key = event.is_listed, event.link_key
    check_event(event)
    if "questions" in fields:
        forget_said(db, event, before["questions"])

    rule = event.recurrence_rules[0] if event.recurrence_rules else None
    repeats = data.get("repeats")
    # On other days or at another time, others of its dates are on days without classes.
    skips_again = skips and data.get("repeats", "start_datetime" in fields)
    if skips_again:
        keep_days_off(db, event)
    if rule and "repeats" in data and repeats is None:
        # The database deletes the exceptions of the rule with it.
        db.query(RecurrenceRule).filter_by(event_id=event.id).delete()
    elif rule:
        if "start_datetime" in fields:
            check_first_date(event.start_datetime)
        move_recurrence(db, rule, before, event)
    if repeats is not None:
        check_repeats(repeats, event.start_datetime)
        skips_again = repeats.get("skips_days_off", skips)
        _save_repeats(db, event, rule or RecurrenceRule(event_id=event.id), repeats)
    if skips_again:
        skip_days_off(db, event)


def _save_repeats(db, event: Event, rule: RecurrenceRule, repeats: dict) -> None:
    save_recurrence_rule(
        db,
        rule,
        frequency=repeats["frequency"],
        interval=repeats.get("interval") or 1,
        start_datetime=event.start_datetime,
        **{name: repeats.get(name) for name in PATTERN},
    )
    start = event.start_datetime.astimezone(ZoneInfo(event.event_timezone))
    if not is_on_pattern(rule, start):
        abort(400, "The first date is not on one of its days")


def _flush(db) -> None:
    try:
        db.flush()
    except IntegrityError as error:
        if "events_unique_soc" not in str(error.orig):
            raise
        db.rollback()
        abort(409, "This event already exists")


def _build_dates(
    db,
    events: list[Event],
    message: str | None = None,
    known: dict[datetime, datetime] | None = None,
) -> Changes:
    _flush(db)
    ids = {event.id for event in events}
    changes = build_occurrences(db, ids, message, known)
    dates = select(EventOccurrence.event_id).where(EventOccurrence.event_id.in_(ids))
    if set(db.scalars(dates)) != ids:
        abort(400, "The event would have no dates")
    for event in events:
        longest = 7 if event.recurrence_rules else 366
        if event.end_datetime - event.start_datetime > timedelta(days=longest):
            abort(400, f"The event can last at most {longest} days")
    return changes


def check_category(db, org_id: int, category_id: int) -> None:
    """It has to be one of the host, and one that the person may edit."""
    category = db.get(Category, category_id)
    if not category or category.org_id != org_id:
        abort(400, "Category does not belong to that org")
    if not can_edit_category(db, org_id, category_id):
        abort(403)


def where(db, data: dict) -> tuple[int, int]:
    """The host and category of a new event. Without a host the person holds it under their own name, without a category see default_category_id."""
    org_id, category_id = data.get("org_id"), data.get("category_id")
    if org_id is None and category_id is None:
        org_id = own_host(db, me()).id
    try:
        org_id = int(org_id or "")
        category_id = category_id if category_id is None else int(category_id)
    except (TypeError, ValueError):
        abort(400, "org_id and category_id must be integers")
    if category_id is None:
        if not is_org_member(db, org_id):
            abort(403)
        org = db.get(Organization, org_id)
        if not org:
            abort(404, "Organization not found")
        title = str(data.get("title") or "")
        category_id = default_category_id(db, org, me(), title)
    check_category(db, org_id, category_id)
    return org_id, category_id
