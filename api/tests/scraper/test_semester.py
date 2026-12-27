import datetime
from datetime import date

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
        # Past what is known.
        (datetime.date(2028, 7, 1), "Fall 2028"),
    ],
)
def test_upcoming_term(today, expected):
    assert upcoming_term(today) == expected


def test_a_semester_counts_until_its_last_day_of_classes():
    assert terms_ahead(date(2026, 12, 4))[:2] == ["Fall_26", "Spring_27"]
    assert terms_ahead(date(2026, 12, 5))[:2] == ["Spring_27", "Fall_27"]


def test_it_says_early_what_is_missing():
    assert what_is_missing(date(2027, 2, 1)) == []
    assert what_is_missing(date(2027, 6, 20)) == [
        "Fall_27 in Doha, Qatar",
        "Fall_27 in Kigali, Rwanda",
    ]
    assert "Fall_28 in Pittsburgh, Pennsylvania" in what_is_missing(date(2028, 2, 1))
