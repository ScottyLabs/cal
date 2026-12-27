import datetime as dt
import pathlib
from datetime import date

import pytest

from app.models.models import RecurrenceRule
from app.models.recurrence_rule import get_rrule_from_db_rule
from app.utils.date import DEFAULT_TZ
from scraper import sasc
from scraper.sasc import SI, NotPosted, parse_si_page, parse_tutoring_page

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
        ("03121", "MO", "17:00-18:00", "POS 151"),
        ("03121", "SU", "14:00-15:00", "POS 151"),
        ("06223", "TU", "17:00-18:00", "WEH 5302"),
        ("06223", "TH", "16:00-17:00", "POS 282"),
        ("21241", "WE", "17:00-18:00", "POS 146"),
        ("21241", "SU", "14:00-15:00", "HOA 107"),
        ("21241", "WE", "17:00-18:00", "Margaret Morrison A14"),
        ("42202", "SU", "12:00-13:00", "HOA 107"),
        ("42202", "WE", "17:00-18:00", "Virtual (Zoom)"),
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
        ("21241", "TH", "17:00-18:00", "Posner A63"),
        ("21241", "TH", "18:00-19:00", "Posner A63"),
        ("21254", "WE", "17:00-19:30", "Posner 280"),
        ("21256", "SU", "17:00-18:00", "Posner A62"),
    ]


def test_tutoring_page_with_the_time_in_the_day_cell_and_courses_spanning_rows():
    schedule = parse_tutoring_page(page("sasc_tutoring_fall_2026.html"))

    assert schedule.semester == "Fall_26"
    assert schedule.unreadable == []
    fifth_ave = "Fifth Ave Neighborhood Commons - Multipurpose Room"
    tepper = "Deloitte Innovation Hub Tepper 3808"
    assert times(schedule) == [
        ("03121", "SU", "19:30-21:30", "Posner 282"),
        ("15112", "MO", "19:30-21:30", "Posner 282"),
        ("15112", "TU", "20:00-21:30", tepper),
        ("15112", "TH", "19:30-21:30", "Highmark 205"),
        ("21127", "SU", "19:30-21:30", fifth_ave),
        ("21127", "TU", "20:00-21:30", tepper),
    ]


def test_tutoring_page_with_a_default_time_and_several_courses_per_row():
    schedule = parse_tutoring_page(page("sasc_tutoring_fall_2025.html"))

    assert schedule.semester == "Fall_25"
    assert schedule.begins == dt.date(2025, 9, 2)
    assert schedule.unreadable == []
    tartan = "Highmark Block-Kelley Tartan Room"
    assert times(schedule) == [
        ("03121", "TU", "20:00-22:00", "Posner A63"),
        ("21090", "TH", "19:30-21:30", tartan),
        ("21260", "TH", "19:30-21:30", tartan),
        ("21111", "WE", "19:30-21:30", tartan),
        ("21112", "WE", "19:30-21:30", tartan),
        ("21120", "WE", "19:30-21:30", tartan),
        ("21122", "WE", "19:30-21:30", tartan),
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
    with pytest.raises(NotPosted, match="#si-table"):
        parse_si_page(empty)
    with pytest.raises(NotPosted, match="#dropintable"):
        parse_tutoring_page(empty)

    html = page("sasc_si_fall_2026.html").replace("Fall 2026 SI Schedule", "Schedule")
    with pytest.raises(RuntimeError, match="No semester"):
        parse_si_page(html)


def test_a_start_banner_from_another_year_is_ignored():
    html = page("sasc_si_spring_2025.html").replace("Spring 2025", "Spring 2027")
    # January 21st is a Thursday in 2027.
    assert parse_si_page(html).begins is None


def build(schedule):
    return sasc.build(
        schedule, SI, 1, {f"SI {s.course_num}": 5 for s in schedule.sessions}
    )


def dates(weekly):
    rule = RecurrenceRule(
        frequency="WEEKLY",
        interval=1,
        by_day=list(weekly.by_day),
        start_datetime=weekly.start,
        until=weekly.until,
    )
    starts = get_rrule_from_db_rule(rule, DEFAULT_TZ)
    return [day.date() for day in starts if day not in weekly.skip]


def test_sessions_run_from_the_second_week_to_the_end_of_classes():
    schedule = parse_si_page(page("sasc_si_fall_2026.html"))
    listings = build(schedule)

    assert len(listings) == len(schedule.sessions)
    days = {}
    for listing in listings:
        weekday = listing.fields["start_datetime"].strftime("%a")
        days[weekday] = [f"{d:%m-%d}" for d in dates(listing.repeats)]
    # Classes run Aug 24 to Dec 4. Labor Day, Fall Break (Oct 12 to 18) and Thanksgiving (Nov 25 to 29) are off, but SASC is back on the Sunday before classes resume.
    assert days["Mon"] == (
        "08-31 09-14 09-21 09-28 10-05 10-19 10-26 11-02 11-09 11-16 11-23 11-30".split()
    )
    assert days["Sun"] == (
        "09-13 09-20 09-27 10-04 10-18 10-25 11-01 11-08 11-15 11-22 11-29".split()
    )
    assert days["Wed"][-3:] == ["11-11", "11-18", "12-02"]

    sunday = listings[1].fields
    assert sunday["title"] == "Supplemental Instruction 03-121"
    assert sunday["semester"] == "Fall_26"
    assert sunday["event_type"] == "ACADEMIC"
    assert sunday["start_datetime"].strftime("%a %H:%M %Z") == "Sun 14:00 EDT"
    assert sunday["end_datetime"] - sunday["start_datetime"] == dt.timedelta(hours=1)


def test_start_banner_moves_the_first_session_but_not_the_identity():
    html = page("sasc_si_spring_2025.html").replace("Spring 2025", "Spring 2027")
    html = html.replace("January 21st", "February 2nd")
    with_banner = build(parse_si_page(html))
    later = html.replace("Tuesday, February 2nd", "")
    without_banner = build(parse_si_page(later))

    assert dates(with_banner[0].repeats)[0] == dt.date(2027, 2, 4)
    assert [listing.fields for listing in with_banner] == [
        listing.fields for listing in without_banner
    ]


def test_sections_that_share_a_session_become_one_event():
    schedule = parse_si_page(page("sasc_si_fall_2026.html"))
    linstedt = schedule.sessions[0]
    shared = linstedt._replace(description="Modern Biology (Wisniewski) with Hayden")
    [listing] = build(schedule._replace(sessions=[linstedt, shared]))

    assert listing.fields["description"].split("\n") == [
        linstedt.description,
        shared.description,
    ]


@pytest.fixture
def si_page(mocker):
    """What the site answers."""
    answer = mocker.patch.object(sasc, "fetch").return_value
    answer.content = page("sasc_si_fall_2026.html")
    return answer


def test_a_page_is_read_until_its_classes_are_over(si_page):
    assert sasc.read(SI, date(2026, 12, 4)).semester == "Fall_26"
    assert sasc.read(SI, date(2026, 12, 23)) is None


def test_a_page_without_a_schedule_is_a_problem_only_when_there_should_be_one(si_page):
    si_page.content = "<p>Check back in January.</p>"
    assert sasc.read(SI, date(2026, 12, 23)) is None
    assert sasc.read(SI, date(2027, 1, 25)) is None
    with pytest.raises(NotPosted):
        sasc.read(SI, date(2027, 2, 15))


def test_an_empty_schedule_is_refused(si_page, mocker):
    empty = parse_si_page(si_page.content)._replace(sessions=[])
    program = SI._replace(parse=lambda html: empty)
    with pytest.raises(RuntimeError, match="no SI sessions"):
        sasc.read(program, date(2026, 10, 1))
