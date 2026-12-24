from datetime import date, timedelta

import pytest

from app.models.going import how_days_repeat

SUNDAY = date(2027, 2, 21)


@pytest.mark.parametrize(
    "days, expected",
    [
        ([0], None),
        ([0, 7], "weekly"),
        ([0, 7, 14, 28, 35], "weekly"),
        # Two concerts on a Sunday, six weeks apart.
        ([0, 42], "other"),
        ([0, 28, 56], "other"),
        ([0, 1, 2], "other"),
    ],
)
def test_weekly_is_most_weeks(days, expected):
    assert how_days_repeat({SUNDAY + timedelta(days=n) for n in days}) == expected
