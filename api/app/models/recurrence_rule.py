import logging
from calendar import monthrange
from datetime import datetime, timedelta
from typing import List, Optional, Union
from zoneinfo import ZoneInfo

from dateutil.rrule import (
    DAILY,
    FR,
    MO,
    MONTHLY,
    SA,
    SU,
    TH,
    TU,
    WE,
    WEEKLY,
    YEARLY,
    rrule,
    rruleset,
    weekday,
)

from app.models.enums import FrequencyType
from app.models.models import (
    EventOverride,
    RecurrenceExdate,
    RecurrenceRdate,
    RecurrenceRule,
)
from app.utils.date import _ensure_aware, ensure_aware_datetime

log = logging.getLogger(__name__)


def save_recurrence_rule(
    db,
    rule: RecurrenceRule,
    frequency: FrequencyType,
    interval: int,
    start_datetime: datetime,
    count: int | None = None,
    until: str | None = None,
    by_month: int | None = None,
    by_month_day: int | None = None,
    by_day: List[str] | None = None,
):
    """Writes a pattern to a new or existing rule. Without `count` and `until` it goes on: its dates are stored up to the HORIZON, and extend_occurrences adds the next ones."""
    rule.frequency = frequency
    rule.interval = interval
    rule.start_datetime = ensure_aware_datetime(start_datetime)
    rule.count = count
    rule.until = ensure_aware_datetime(until) if until else None
    rule.by_month = by_month
    rule.by_month_day = by_month_day
    rule.by_day = by_day

    db.add(rule)
    db.flush()
    db.refresh(rule)
    return rule


def how_it_repeats(rule: RecurrenceRule) -> str:
    """ "weekly" or "other"."""
    weekly = rule.frequency is FrequencyType.WEEKLY and (rule.interval or 1) == 1
    return "weekly" if weekly else "other"


def recurrence_rule_to_dict(rule: RecurrenceRule) -> dict:
    return {
        "frequency": rule.frequency and rule.frequency.value,
        "interval": rule.interval,
        "count": rule.count,
        "until": rule.until.isoformat() if rule.until else None,
        "by_day": rule.by_day,
        "by_month": rule.by_month,
        "by_month_day": rule.by_month_day,
    }


# Mapping for weekday strings to dateutil constants
WEEKDAY_MAP = {"MO": MO, "TU": TU, "WE": WE, "TH": TH, "FR": FR, "SA": SA, "SU": SU}


def parse_by_day_array(
    by_day_list: Optional[List[str]],
) -> Optional[List[Union[weekday]]]:
    """
    Converts a list like ["MO", "3FR", "-1TU"] into dateutil.rrule weekday objects.
    """
    if not by_day_list:
        return None

    byweekday = []
    for item in by_day_list:
        if not item:
            continue
        item = item.strip().upper()

        if len(item) > 2 and item[:-2].lstrip("-").isdigit():
            pos = int(item[:-2])
            day = item[-2:]
            if day in WEEKDAY_MAP:
                day_const = WEEKDAY_MAP[day]
                byweekday.append(weekday(day_const.weekday, pos))
            else:
                log.warning("Skipping unrecognized day: %s", item)
        elif item in WEEKDAY_MAP:
            byweekday.append(WEEKDAY_MAP[item])
        else:
            log.warning("Skipping unrecognized by_day entry: %s", item)

    return byweekday if byweekday else None


def get_rrule_from_db_rule(rule, event_tz) -> rrule | rruleset:
    """
    Constructs a dateutil.rrule object from a database recurrence rule. Without a pattern it has the dates one by one.
    Assumes `rule` has attributes: frequency, interval, start_datetime, count, until,
    by_day (List[str]), by_month (int or List[int]), by_month_day (int or List[int]).
    """
    assert rule.start_datetime.tzinfo is not None, (
        "RRULE start_datetime must be tz-aware"
    )
    assert event_tz is not None, "event_tz must not be None"

    if not rule.frequency:
        dates = rruleset()
        for added in rule.recurrence_rdates:
            dates.rdate(added.rdate.astimezone(event_tz))
        return dates

    freq_map = {"DAILY": DAILY, "WEEKLY": WEEKLY, "MONTHLY": MONTHLY, "YEARLY": YEARLY}

    # Fix: allow either Enum or string
    raw_freq = (
        rule.frequency.value if hasattr(rule.frequency, "value") else rule.frequency
    )
    freq = freq_map[raw_freq]
    if freq is None:
        raise ValueError(f"Unsupported frequency: {rule.frequency.value}")

    interval = rule.interval or 1
    count = rule.count

    # generate RRULE in local time
    dtstart = _ensure_aware(rule.start_datetime).astimezone(event_tz)

    until = None
    if rule.until:
        until = _ensure_aware(rule.until).astimezone(event_tz)

    by_day_array = parse_by_day_array(rule.by_day or [])
    by_month = rule.by_month
    by_month_day = rule.by_month_day

    kwargs = {
        "freq": freq,
        "dtstart": dtstart,
        "interval": interval,
    }
    if count:
        kwargs["count"] = count
    if until:
        kwargs["until"] = until
    if by_day_array:
        kwargs["byweekday"] = by_day_array
    if by_month:
        kwargs["bymonth"] = [by_month] if isinstance(by_month, int) else by_month
    if by_month_day:
        kwargs["bymonthday"] = (
            [by_month_day] if isinstance(by_month_day, int) else by_month_day
        )

    # Guardrail (prevents future regressions)
    assert kwargs["dtstart"].tzinfo == event_tz

    return rrule(**kwargs)


def _shift_day(code: str, new_start: datetime, days: int) -> str:
    """Move a by_day entry ("MO", "2TU", "-1FR") along with the start date."""
    weekdays = list(WEEKDAY_MAP)
    day = weekdays[(weekdays.index(code[-2:]) + days) % 7]
    if len(code) == 2:
        return day
    if code.startswith("-"):
        month_days = monthrange(new_start.year, new_start.month)[1]
        return f"-{(month_days - new_start.day) // 7 + 1}{day}"
    return f"{(new_start.day - 1) // 7 + 1}{day}"


def move_recurrence(db, rule: RecurrenceRule, before: dict, event) -> None:
    """
    Make a series follow an edit of its event. `before` is the event's as_dict() from before the edit.

    Exceptions (EXDATE, RDATE, overrides) are matched to occurrences by exact time, so they move with the series.
    Moving the start off the pattern moves the pattern too (Mondays become Tuesdays). Moving it to another date on the pattern only changes when the series starts, and so does any move of a start that was never on it (SOC sections start on the first day of the semester, not of class).
    """
    overrides = db.query(EventOverride).filter_by(rrule_id=rule.id).all()

    # Imported overrides copy every field of the event, changed or not. Clear the copies so the new values show through.
    duration = before["end_datetime"] - before["start_datetime"]
    for o in overrides:
        for field in ("title", "description", "location"):
            if getattr(o, f"new_{field}") == before[field]:
                setattr(o, f"new_{field}", None)
        if o.new_end == (o.new_start or o.recurrence_date) + duration:
            o.new_end = None
        if o.new_start == o.recurrence_date:
            o.new_start = None

    old_tz = ZoneInfo(before["event_timezone"])
    new_tz = ZoneInfo(event.event_timezone)
    old_start = before["start_datetime"].astimezone(old_tz)
    new_start = event.start_datetime.astimezone(new_tz)
    delta = new_start.replace(tzinfo=None) - old_start.replace(tzinfo=None)
    days = (new_start.date() - old_start.date()).days

    # Dates without a pattern all move along.
    if days and rule.frequency:
        weekly = FrequencyType(rule.frequency) == FrequencyType.WEEKLY
        if weekly and not rule.by_day:
            rule.by_day = [list(WEEKDAY_MAP)[old_start.weekday()]]
        pattern = get_rrule_from_db_rule(rule, old_tz)
        assert isinstance(pattern, rrule)
        pattern = pattern.replace(count=None, until=None)
        old_fits, new_fits = (
            next(iter(pattern.replace(dtstart=start))).date() == start.date()
            for start in (old_start, new_start)
        )
        if new_fits or not old_fits:
            delta -= timedelta(days=days)
        else:
            if rule.by_day:
                rule.by_day = [_shift_day(d, new_start, days) for d in rule.by_day]
            if rule.by_month_day:
                rule.by_month_day = new_start.day
            if rule.by_month:
                rule.by_month = new_start.month
    rule.start_datetime = event.start_datetime

    def moved(dt):
        local = dt.astimezone(old_tz).replace(tzinfo=None) + delta
        return local.replace(tzinfo=new_tz)

    for exdate in db.query(RecurrenceExdate).filter_by(rrule_id=rule.id):
        exdate.exdate = moved(exdate.exdate)
    for rdate in db.query(RecurrenceRdate).filter_by(rrule_id=rule.id):
        rdate.rdate = moved(rdate.rdate)
    for o in overrides:
        o.recurrence_date = moved(o.recurrence_date)
        if o.new_end and not o.new_start:
            o.new_end = moved(o.new_end)
    # Without this a later start time would drop the last date.
    if rule.until:
        rule.until = moved(rule.until)
    db.flush()
