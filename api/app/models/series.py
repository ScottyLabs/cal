"""The dates of a host, with a thing that happens again and again said once.

Many clubs post every meeting as an event of its own, so a series is everything with the same title, whether or not it has a recurrence rule.
"""

from collections import Counter, defaultdict
from datetime import datetime
from zoneinfo import ZoneInfo

from app.models.recurrence_rule import how_it_repeats
from app.models.schedule_sections import DAYS

# Fewer dates than this are not a habit.
MIN_DATES = 4


def group_series(rows, now: datetime) -> tuple[list[dict], list[dict]]:
    """What is still to come, each with its next date and soonest first, and what is over, each with its last date and latest first. `rows`: the dates of one host in order."""
    by_title = defaultdict(list)
    for row in rows:
        by_title[row.title.strip().casefold()].append(row)

    upcoming, past = [], []
    for dates in by_title.values():
        coming = [row for row in dates if row.end_datetime >= now]
        if coming:
            upcoming.append(
                _to_dict(coming[0], len(coming) - 1, usual_days(dates, now))
            )
        else:
            past.append(_to_dict(dates[-1], 0, []))
    upcoming.sort(key=lambda series: series["start_datetime"])
    past.sort(key=lambda series: series["start_datetime"], reverse=True)
    return upcoming, past


def usual_days(rows, now: datetime) -> list[dict]:
    """The weekdays on which it happens in most weeks, from the first date to the last, and will happen again: [{"day": "SA", "time": "13:00"}]. The time is None if no time is usual."""
    by_day = defaultdict(list)
    for row in rows:
        start = row.start_datetime.astimezone(ZoneInfo(row.event_timezone))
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


def _to_dict(row, more_dates: int, days: list[dict]) -> dict:
    return {
        "event_id": row.event_id,
        "title": row.title,
        "start_datetime": row.start_datetime.isoformat(),
        "end_datetime": row.end_datetime.isoformat(),
        "is_all_day": row.is_all_day,
        "event_timezone": row.event_timezone,
        "location": row.location,
        "source_url": row.source_url,
        "repeats": how_it_repeats(row.frequency, row.interval),
        "more_dates": more_dates,
        "usual_days": days,
    }
