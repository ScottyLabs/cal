import pytest

from app.utils.about import MAX_LENGTH, first_sentence

LONG = "We " + "really " * 30 + "like birds."


@pytest.mark.parametrize(
    "description, about",
    [
        (None, None),
        ("Let's hoop.", "Let's hoop."),
        # No full stop, but it is all there is.
        ("To promote figure skating at CMU", "To promote figure skating at CMU"),
        (
            "The Frame is a non-profit, student-run art space. Come by.",
            "The Frame is a non-profit, student-run art space.",
        ),
        # A short sentence brings the next one along.
        (
            "We play games. We provide a venue for\nboard games. Join us.",
            "We play games. We provide a venue for board games.",
        ),
        (
            "We fold paper, e.g. Cranes and boats, in the U.S. All are welcome.",
            "We fold paper, e.g. Cranes and boats, in the U.S. All are welcome.",
        ),
        # Never cut inside a sentence, nor left at a greeting.
        (LONG, None),
        (f"Welcome! {LONG}", None),
        (f"1. {LONG} 2. {LONG}", None),
    ],
)
def test_about_is_the_first_sentence_that_says_something(description, about):
    assert first_sentence(description) == about
    assert about is None or len(about) <= MAX_LENGTH
