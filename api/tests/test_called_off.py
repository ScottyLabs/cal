import pytest

from app.utils.text import is_called_off


@pytest.mark.parametrize(
    ("title", "is_off"),
    [
        ("CANCELED: Game Night", True),
        ("[Cancelled] Game Night", True),
        ("Cancelled - Game Night", True),
        ("Game Night (canceled)", True),
        ("Canceled", True),
        ("Canceled Plans Night", False),
        ("Panel: what canceled means", False),
        ("Game Night", False),
    ],
)
def test_titles_that_say_that_an_event_is_canceled(title, is_off):
    assert is_called_off(title) == is_off
