"""The pictures that people upload: the poster of an event, the logo of a club."""

import secrets


def new_secret() -> str:
    """In the address of a picture. Another one has another address, so that each can be kept for good."""
    return secrets.token_urlsafe(6)


def picture_path(event_id: int, picture: str | None) -> str | None:
    """Where the poster that a host uploaded is, under /api/pictures/."""
    return picture and f"{event_id}/{picture}"


def is_uploaded(logo_url: str | None) -> bool:
    """Not one from TartanConnect."""
    return "/api/logos/" in (logo_url or "")
