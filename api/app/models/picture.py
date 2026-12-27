def picture_path(event_id: int, picture: str | None) -> str | None:
    """Where the poster that a host uploaded is, under /api/pictures/."""
    return picture and f"{event_id}/{picture}"
