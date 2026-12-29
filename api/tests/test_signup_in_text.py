"""Sentences from real events, with shorter links."""

import pytest

from app.services.signup_in_text import signup_in_text

LINK = "https://forms.gle/4HCz"


@pytest.mark.parametrize(
    "text",
    [
        f"REGISTER:\n{LINK}",
        f"No experience is needed.\n\nPlease RSVP through our Google Form: {LINK}.",
        f"Registration is now open:\n{LINK}",
        f"Learn more: https://tartanhacks.com/\nRegistration Link: {LINK}",
        f"Come by! Sign up here ({LINK})",
        f"Tickets: {LINK}\nTickets: {LINK}",
    ],
)
def test_finds_where_people_sign_up(text):
    assert signup_in_text(text) == LINK


@pytest.mark.parametrize(
    "text",
    [
        None,
        "Register at the door.",
        f"If you plan to bring a dish, please sign up here: {LINK}",
        f"Sign up to make something here: {LINK}",
        f"Learn more: {LINK}",
        f"Tepper: Register: {LINK}/a\nCIT: Register: {LINK}/b",
        f"Register: {LINK}/a\nRSVP: {LINK}/b",
    ],
)
def test_finds_nothing_that_is_not_for_everyone(text):
    assert signup_in_text(text) is None
