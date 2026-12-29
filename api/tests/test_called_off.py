import pytest

from app.utils.text import has_free_food, is_called_off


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


@pytest.mark.parametrize(
    ("text", "is_free"),
    [
        ("Free pizza at 6", True),
        ("Come by! Lunch will be provided.", True),
        ("Gluten-free food is on sale", False),
        ("There is no free food", False),
        ("Lunch will not be provided", False),
        ("Feel free. Food trucks are outside", False),
    ],
)
def test_free_food_is_only_what_is_called_that(text, is_free):
    assert has_free_food(text) is is_free
