from datetime import datetime, timedelta

from scraper.helpers.event import event_identity
from scraper.helpers.recurrence import build_rrule_from_parts
from scraper.helpers.timezone import DEFAULT_TZ

_WEEKDAY = {"M": 0, "T": 1, "W": 2, "R": 3, "F": 4, "S": 5, "U": 6}


def session_name(program, session):
    """Both the category and the event title, e.g. "SI 21127"."""
    return f"{program} {session.course_num}"


def build_events_and_rrules(
    schedule, program, source_url, calendar, org_id, category_id_by_name, agent_run_id
):
    """One weekly ACADEMIC event per session, until the last day of classes."""
    # SASC starts in the second week of classes and says when in a banner that it later takes down.
    # The event's own start must not depend on that banner, or a rerun could not tell a Tuesday session from a Thursday one.
    second_week = _next_weekday(calendar.first_day + timedelta(days=1), "M")
    begins = second_week
    if schedule.begins and calendar.first_day <= schedule.begins <= calendar.last_day:
        begins = schedule.begins

    events = {}
    rrules = {}
    for s in schedule.sessions:
        name = session_name(program, s)
        first_day = _next_weekday(second_week, s.day)
        start = datetime.combine(first_day, s.start_time, tzinfo=DEFAULT_TZ)
        end = datetime.combine(first_day, s.end_time, tzinfo=DEFAULT_TZ)
        identity = event_identity(
            org_id, name, schedule.semester, start, end, s.location
        )
        if identity in events:
            # Two sections of a course that share a session are one event.
            if s.description not in events[identity]["description"].split("\n"):
                events[identity]["description"] += f"\n{s.description}"
            continue

        events[identity] = {
            "org_id": org_id,
            "title": name,
            "semester": schedule.semester,
            "start_datetime": start,
            "end_datetime": end,
            "location": s.location,
            "is_all_day": False,
            "event_timezone": str(DEFAULT_TZ),
            "category_id": category_id_by_name[name],
            "agent_run_id": agent_run_id,
            "description": s.description,
            "event_type": "ACADEMIC",
            "source_url": source_url,
            "_identity": identity,  # runtime-only
        }
        rrules[identity] = {
            **build_rrule_from_parts(
                lecture_days=s.day,
                sem_start=_next_weekday(begins, s.day),
                sem_end=calendar.last_day,
                start_time=s.start_time,
                tz=DEFAULT_TZ,
                days_off=_days_off(calendar, s),
            ),
            "_identity": identity,
        }

    return list(events.values()), list(rrules.values())


def _days_off(calendar, session):
    """SASC stops on the Friday before a break and is back on the Sunday before
    classes are ("Services will resume Sunday 10/19"), so a weekend goes with
    the Monday after it."""
    days = calendar.days_off(session.course_num, session.start_time)
    mondays = [day for day in days if day.weekday() == 0]
    weekends = {day - timedelta(days=n) for day in mondays for n in (1, 2)}
    return {day for day in days if day.weekday() != 6} | weekends


def _next_weekday(day, letter):
    return day + timedelta(days=(_WEEKDAY[letter] - day.weekday()) % 7)
