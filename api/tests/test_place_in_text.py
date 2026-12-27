import pytest

from app.services.place_in_text import place_in_text

HYBRID = "Come in person, or join us online. We meet via Zoom."


# From real events on TartanConnect that hide their place.
@pytest.mark.parametrize(
    ("title", "text", "place"),
    [
        (
            "Club Meeting",
            "Come fold with us! We meet in the CUC Class of '89 room",
            "Class of '89 room, CUC",
        ),
        (
            "Bible study",
            "Every Thursday, 8 PM in the Highmark Center, Room 104 (Well-being Lab)",
            "Highmark Center 104",
        ),
        (
            "Worship",
            "Join Sundays at 4005 Murray Ave in Pittsburgh, just 10 minutes by bus",
            "4005 Murray Ave",
        ),
        (
            "Tartan Tuesday",
            "Win prizes by visiting the Alumni House (5017 Forbes Ave.) from noon",
            "Alumni House",
        ),
        ("Talk", "When: 1:00 PM\nWhere: TEP 2111, Tepper School", "TEP 2111"),
        ("Advising - De Fer, Hunt Library", "Any questions?", "Hunt Library"),
        ("MCC Virtual Workshop", "Learn to negotiate.", "Online"),
        ("Info session", "It will be held via Zoom, please RSVP.", "Online"),
        # Two places, or a place for something else.
        ("A Cappella", "Meet in Wean Hall, then join us in Porter Hall.", None),
        ("Hybrid", HYBRID, None),
        ("Dinner", "Pick up your ticket in Doherty Hall.", None),
        ("Visit", "She works at Hunt Library.", None),
        # Pitt has a Posner Hall of its own.
        ("Concert", "It is in the Posner Hall of the University of Pittsburgh.", None),
        # Someone's home.
        ("Holiday party", "\U0001f4cd Natalie's House, 5522 Baum Blvd", None),
        ("Wine night", "Location: 5522 Baum Blvd, Rooftop", None),
        ("Study night", "Bring your notes.", None),
    ],
)
def test_the_place_that_a_text_names(title, text, place):
    assert place_in_text(title, text) == place
