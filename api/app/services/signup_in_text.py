"""The link where the text of an event asks people to sign up: "RSVP here: https://..."."""

import re

# Only what is asked of everyone who comes, so it begins its sentence: not "If you bring a dish, sign up here: ...".
_ASKED = re.compile(
    r"(?:^|\n|[.!?|]\s)\W*(?:please\s+)?"
    r"(?:register|registration|rsvp|sign[ -]?up|(?:get |buy )?tickets)"
    r"(?:\s+(?:is (?:now )?open|(?:through|via|on|with|using)\s[^\n.:]{1,30}|link|form|here|now|online|at))*"
    r"\s*[:(]?\s*(https?://[^\s<>\"()]+)",
    re.IGNORECASE,
)


def signup_in_text(description: str | None) -> str | None:
    """None too when there are several: nobody knows which one is for whom."""
    links = {link.rstrip(".,;:!?") for link in _ASKED.findall(description or "")}
    return links.pop() if len(links) == 1 else None
