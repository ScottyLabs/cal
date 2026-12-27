import datetime
from datetime import date, timedelta

import pytest

from scraper.semester import (
    get_academic_calendar,
    terms_ahead,
    upcoming_term,
    what_is_missing,
)


def test_semester_without_a_calendar_is_refused():
    with pytest.raises(ValueError, match="No academic calendar for Fall_29"):
        get_academic_calendar("Fall_29")


@pytest.mark.parametrize(
    "today, expected",
    [
        (datetime.date(2026, 12, 4), "Fall 2026"),
        (datetime.date(2026, 12, 23), "Spring 2027"),
        (datetime.date(2027, 4, 30), "Spring 2027"),
        # Past the dates in CALENDARS.
        (datetime.date(2028, 2, 1), "Spring 2028"),
        (datetime.date(2028, 7, 1), "Fall 2028"),
    ],
)
def test_upcoming_term(today, expected):
    assert upcoming_term(today) == expected


def test_a_semester_counts_until_its_last_day_of_classes():
    assert terms_ahead(date(2026, 12, 4))[:2] == ["Fall_26", "Spring_27"]
    assert terms_ahead(date(2026, 12, 5))[:2] == ["Spring_27", "Fall_27"]


def test_the_days_of_the_next_year_add_up():
    """The calendar of the HUB says how many Mondays, Tuesdays and so on have classes."""
    for label, expected in {
        "Fall_27": [13, 13, 13, 13, 13],
        "Spring_28": [13, 14, 14, 13, 13],
    }.items():
        term = get_academic_calendar(label)
        off = term.no_class | term.no_daytime_class
        days = [
            term.first_day + timedelta(n)
            for n in range((term.last_day - term.first_day).days + 1)
        ]
        counts = [
            sum(day.weekday() == weekday and day not in off for day in days)
            for weekday in range(5)
        ]
        assert counts == expected


def test_it_says_early_what_to_add():
    assert what_is_missing(date(2027, 2, 1)) == []
    assert what_is_missing(date(2027, 7, 1)) == [
        "Fall_27 in Doha, Qatar",
        "Fall_27 in Kigali, Rwanda",
    ]
    assert "the next semesters" in what_is_missing(date(2028, 3, 15))
