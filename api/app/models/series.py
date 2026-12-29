"""The dates of a host, with a thing that happens again and again said once.

Many clubs post every meeting as an event of its own, so a series is everything with the same title, whether or not it has a recurrence rule.
"""

from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import datetime
from zoneinfo import ZoneInfo

from app.models.going import day_of
from app.models.models import EventOccurrence
from app.models.picture import picture_path, poster_of
from app.models.schedule_sections import DAYS

# Fewer dates than this are not a habit.
MIN_DATES = 4
# How many dates after the next one are said.
NEXT = 4


def group_series(
    rows: Iterable[EventOccurrence], repeats: dict[int, str | None], now: datetime
) -> tuple[list[dict], list[dict]]:
    """What is still to come, each with its next date and soonest first, and what is over, each with its last date and latest first. `rows`: dates in order, `repeats`: from how_events_repeat."""
    series = defaultdict(list)
    # Of what goes on with another name since a change.
    names: dict[int, tuple[int, str]] = {}
    for row in rows:
        event = row.event
        title = event.org_id, row.title.strip().casefold()
        first = event.follows_id or event.id
        if row.title == event.title:
            title = names.setdefault(first, title)
        # People sign up for one event with a guest list, not for others with its title.
        series[first if event.guest_list else title].append(row)

    upcoming, past = [], []
    for dates in series.values():
        coming = [row for row in dates if row.over_at >= now]
        if coming:
            upcoming.append(
                _to_dict(coming[0], repeats, coming[1:], usual_days(dates, now))
            )
        else:
            past.append(_to_dict(dates[-1], repeats, [], []))
    upcoming.sort(key=lambda series: series["start_datetime"])
    past.sort(key=lambda series: series["start_datetime"], reverse=True)
    return upcoming, past


def usual_days(rows: list[EventOccurrence], now: datetime) -> list[dict]:
    """The weekdays on which it happens in most weeks, from the first date to the last, and will happen again: [{"day": "SA", "time": "13:00"}]. The time is None if no time is usual."""
    by_day = defaultdict(list)
    for row in rows:
        start = row.start_datetime.astimezone(ZoneInfo(row.event.event_timezone))
        by_day[DAYS[start.isoweekday() % 7]].append(start)

    usual = []
    for day in sorted(by_day, key=DAYS.index):
        starts = by_day[day]
        dates = {start.date() for start in starts}
        weeks = (max(dates) - min(dates)).days / 7
        # Every other week is not most weeks.
        if len(dates) < MIN_DATES or len(dates) - 1 <= weeks / 2 or max(starts) < now:
            continue
        times = Counter(start.strftime("%H:%M") for start in starts)
        time, count = times.most_common(1)[0]
        is_usual = count > len(starts) / 2 and not rows[0].is_all_day
        usual.append({"day": day, "time": time if is_usual else None})
    return usual


def _link(row: EventOccurrence) -> dict:
    return {
        "event_id": row.event_id,
        "key": row.event.key,
        "day": day_of(row.start_datetime, row.event.event_timezone).isoformat(),
    }


def _next_on(day: str, dates: list[EventOccurrence], now: datetime) -> dict:
    """The link of the next one on this weekday, which usual_days() says there is."""
    for row in dates:
        on = day_of(row.start_datetime, row.event.event_timezone)
        if row.over_at >= now and DAYS[on.isoweekday() % 7] == day:
            return _link(row)
    raise ValueError(f"No date on {day} is still to come")


def weekly_hours(rows: Iterable[EventOccurrence], now: datetime) -> list[dict]:
    """The hours held in a normal week, in order of day and time. `rows`: dates in order."""
    by_slot = defaultdict(list)
    for row in rows:
        start, end = (
            at.astimezone(ZoneInfo(row.event.event_timezone)).strftime("%H:%M")
            for at in (row.start_datetime, row.end_datetime)
        )
        slot = (row.title, start, end, row.event.event_timezone, row.location)
        by_slot[slot].append(row)

    hours = [
        {
            "title": title,
            "days": days,
            "start": start,
            "end": end,
            "timezone": timezone,
            "location": location,
            "dates": [_next_on(day, dates, now) for day in days],
        }
        for (title, start, end, timezone, location), dates in by_slot.items()
        if (days := [usual["day"] for usual in usual_days(dates, now)])
    ]
    return sorted(hours, key=lambda h: (DAYS.index(h["days"][0]), h["start"]))


def _to_dict(
    row: EventOccurrence,
    repeats: dict[int, str | None],
    later: list[EventOccurrence],
    days: list[dict],
) -> dict:
    closes = row.event.closes_for(row.start_datetime)
    return {
        **_link(row),
        "title": row.title,
        "start_datetime": row.start_datetime.isoformat(),
        "end_datetime": row.end_datetime.isoformat(),
        "is_all_day": row.is_all_day,
        "event_timezone": row.event.event_timezone,
        "location": row.location,
        "poster": poster_of(row.title, row.event.title, row.event.poster),
        "picture": picture_path(row.event_id, row.event.picture),
        "repeats": repeats.get(row.event_id),
        "guest_list": row.event.guest_list,
        "signup_url": row.event.signup_link,
        "signup_closes": closes and closes.isoformat(),
        "more_dates": len(later),
        "next_dates": [
            {**_link(each), "start": each.start_datetime.isoformat()}
            for each in later[:NEXT]
        ],
        "usual_days": days,
    }
