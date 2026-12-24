import datetime

import pytest

from scraper.semester import get_academic_calendar, terms_ahead, upcoming_term


def test_semester_without_a_calendar_is_refused():
    with pytest.raises(ValueError, match="No academic calendar for Fall_27"):
        get_academic_calendar("Fall_27")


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
    assert terms_ahead(datetime.date(2026, 12, 4)) == ["Fall_26", "Spring_27"]
    assert terms_ahead(datetime.date(2026, 12, 5)) == ["Spring_27"]
