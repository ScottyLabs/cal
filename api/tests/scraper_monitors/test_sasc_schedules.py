import datetime as dt
import pathlib
from types import SimpleNamespace

import pytest

from app.models.recurrence_rule import get_rrule_from_db_rule
from scraper.helpers.semester import get_academic_calendar
from scraper.helpers.timezone import DEFAULT_TZ
from scraper.monitors.academic.peer_tutoring import parse_tutoring_page
from scraper.monitors.academic.supplemental_instruction import parse_si_page
from scraper.transforms.sasc_sessions import build_events_and_rrules

FIXTURES = pathlib.Path(__file__).parent / "fixtures"


def page(name):
    # Rows and banners copied from the real pages: Fall 2026 from Dec 23 2026, the others from web.archive.org.
    return (FIXTURES / name).read_text()


def times(schedule):
    return [
        (s.course_num, s.day, f"{s.start_time:%H:%M}-{s.end_time:%H:%M}", s.location)
        for s in schedule.sessions
    ]


def test_si_page():
    schedule = parse_si_page(page("sasc_si_fall_2026.html"))

    assert schedule.semester == "Fall_26"
    assert schedule.begins is None
    assert schedule.unreadable == []
    assert times(schedule) == [
        ("03121", "M", "17:00-18:00", "POS 151"),
        ("03121", "U", "14:00-15:00", "POS 151"),
        ("06223", "T", "17:00-18:00", "WEH 5302"),
        ("06223", "R", "16:00-17:00", "POS 282"),
        ("21241", "W", "17:00-18:00", "POS 146"),
        ("21241", "U", "14:00-15:00", "HOA 107"),
        ("21241", "W", "17:00-18:00", "Margaret Morrison A14"),
        ("42202", "U", "12:00-13:00", "HOA 107"),
        ("42202", "W", "17:00-18:00", "Virtual (Zoom)"),
    ]
    assert schedule.sessions[0].description == (
        "Modern Biology (Linstedt) with Gabby & Wellesley"
    )


def test_si_page_with_a_start_banner_and_one_off_dates():
    schedule = parse_si_page(page("sasc_si_spring_2025.html"))

    assert schedule.semester == "Spring_25"
    assert schedule.begins == dt.date(2025, 1, 21)
    assert schedule.unreadable == []
    # Not the one-off "Wednesday 3/26/2025 @ ..." lines, nor "will be announced in class".
    assert times(schedule) == [
        ("21241", "R", "17:00-18:00", "Posner A63"),
        ("21241", "R", "18:00-19:00", "Posner A63"),
        ("21254", "W", "17:00-19:30", "Posner 280"),
        ("21256", "U", "17:00-18:00", "Posner A62"),
    ]


def test_tutoring_page_with_the_time_in_the_day_cell_and_courses_spanning_rows():
    schedule = parse_tutoring_page(page("sasc_tutoring_fall_2026.html"))

    assert schedule.semester == "Fall_26"
    assert schedule.unreadable == []
    fifth_ave = "Fifth Ave Neighborhood Commons - Multipurpose Room"
    tepper = "Deloitte Innovation Hub Tepper 3808"
    assert times(schedule) == [
        ("03121", "U", "19:30-21:30", "Posner 282"),
        ("15112", "M", "19:30-21:30", "Posner 282"),
        ("15112", "T", "20:00-21:30", tepper),
        ("15112", "R", "19:30-21:30", "Highmark 205"),
        ("21127", "U", "19:30-21:30", fifth_ave),
        ("21127", "T", "20:00-21:30", tepper),
    ]


def test_tutoring_page_with_a_default_time_and_several_courses_per_row():
    schedule = parse_tutoring_page(page("sasc_tutoring_fall_2025.html"))

    assert schedule.semester == "Fall_25"
    assert schedule.begins == dt.date(2025, 9, 2)
    assert schedule.unreadable == []
    tartan = "Highmark Block-Kelley Tartan Room"
    assert times(schedule) == [
        ("03121", "T", "20:00-22:00", "Posner A63"),
        ("21090", "R", "19:30-21:30", tartan),
        ("21260", "R", "19:30-21:30", tartan),
        ("21111", "W", "19:30-21:30", tartan),
        ("21112", "W", "19:30-21:30", tartan),
        ("21120", "W", "19:30-21:30", tartan),
        ("21122", "W", "19:30-21:30", tartan),
    ]


def test_tutoring_time_is_never_guessed():
    html = page("sasc_tutoring_fall_2026.html").replace("(7:30pm - 9:30pm)", "(TBA)", 1)
    schedule = parse_tutoring_page(html)

    assert len(schedule.sessions) == 5
    assert schedule.unreadable == [
        "03-121 Modern Biology I Sundays (TBA) Posner 282 Ren"
    ]


def test_page_without_a_schedule_or_semester_is_refused():
    # What SASC leaves up between semesters.
    empty = "<p>Check back in August for our upcoming Fall 2025 Schedule.</p>"
    with pytest.raises(RuntimeError, match="No #si-table"):
        parse_si_page(empty)
    with pytest.raises(RuntimeError, match="No #dropintable"):
        parse_tutoring_page(empty)

    html = page("sasc_si_fall_2026.html").replace("Fall 2026 SI Schedule", "Schedule")
    with pytest.raises(RuntimeError, match="No semester"):
        parse_si_page(html)


def test_a_start_banner_from_another_year_is_ignored():
    html = page("sasc_si_spring_2025.html").replace("Spring 2025", "Spring 2027")
    # January 21st is a Thursday in 2027.
    assert parse_si_page(html).begins is None


def build(schedule):
    names = {f"SI {s.course_num}": 5 for s in schedule.sessions}
    calendar = get_academic_calendar(schedule.semester)
    return build_events_and_rrules(schedule, "SI", "https://si", calendar, 1, names, 7)


def occurrences(rrule):
    starts = get_rrule_from_db_rule(SimpleNamespace(**rrule), DEFAULT_TZ)
    return [d.date() for d in starts if d not in rrule["_exdates"]]


def test_sessions_run_from_the_second_week_to_the_end_of_classes():
    schedule = parse_si_page(page("sasc_si_fall_2026.html"))
    events, rrules = build(schedule)

    assert len(events) == len(rrules) == len(schedule.sessions)
    days = {}
    for event, rrule in zip(events, rrules):
        weekday = event["start_datetime"].strftime("%a")
        days[weekday] = [f"{d:%m-%d}" for d in occurrences(rrule)]
    # Classes run Aug 24 to Dec 4. Labor Day, Fall Break (Oct 12 to 18) and Thanksgiving (Nov 25 to 29) are off,
    # but SASC is back on the Sunday before classes resume.
    assert days["Mon"] == (
        "08-31 09-14 09-21 09-28 10-05 10-19 10-26 11-02 11-09 11-16 11-23 11-30".split()
    )
    assert days["Sun"] == (
        "09-13 09-20 09-27 10-04 10-18 10-25 11-01 11-08 11-15 11-22 11-29".split()
    )
    assert days["Wed"][-3:] == ["11-11", "11-18", "12-02"]

    sunday = events[1]
    assert sunday["title"] == "SI 03121"
    assert sunday["semester"] == "Fall_26"
    assert sunday["event_type"] == "ACADEMIC"
    assert sunday["start_datetime"].strftime("%a %H:%M %Z") == "Sun 14:00 EDT"
    assert sunday["end_datetime"] - sunday["start_datetime"] == dt.timedelta(hours=1)


def test_start_banner_moves_the_first_session_but_not_the_identity():
    html = page("sasc_si_spring_2025.html").replace("Spring 2025", "Spring 2027")
    html = html.replace("January 21st", "February 2nd")
    with_banner, rrules = build(parse_si_page(html))
    later = html.replace("Tuesday, February 2nd", "")
    without_banner, _ = build(parse_si_page(later))

    assert occurrences(rrules[0])[0] == dt.date(2027, 2, 4)
    assert [e["_identity"] for e in with_banner] == [
        e["_identity"] for e in without_banner
    ]


def test_sections_that_share_a_session_become_one_event():
    schedule = parse_si_page(page("sasc_si_fall_2026.html"))
    linstedt = schedule.sessions[0]
    shared = linstedt._replace(description="Modern Biology (Wisniewski) with Hayden")
    events, rrules = build(schedule._replace(sessions=[linstedt, shared]))

    assert len(events) == len(rrules) == 1
    assert events[0]["description"].split("\n") == [
        linstedt.description,
        shared.description,
    ]
