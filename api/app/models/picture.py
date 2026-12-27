"""The pictures that people upload: the poster of an event, the logo of a club."""

import re
import secrets


def new_secret() -> str:
    """In the address of a picture. Another one has another address, so that each can be kept for good."""
    return secrets.token_urlsafe(6)


# A flat picture of any size fits in a small file, and whoever draws it needs about 12 bytes for each of its pixels.
MOST_PIXELS = 2000
# The next marker of a JPEG. In the picture itself an FF is followed by 00 or by one of D0 to D7.
_MARKER = re.compile(rb"\xff+([\x01-\xcf\xd8-\xfe])", re.DOTALL)
_WITHOUT_LENGTH = (0x01, 0xD8, 0xD9)
# Start of frame. The three left out are tables.
_FRAMES = set(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}


def jpeg_size(jpeg: bytes) -> tuple[int, int] | None:
    """Its width and height as its header says, or nothing if this is not a JPEG with one picture."""
    if not jpeg.startswith(b"\xff\xd8\xff"):
        return None
    sizes, at = [], 2
    while marker := _MARKER.search(jpeg, at):
        kind, at = marker[1][0], marker.end()
        if kind == 0xD9:
            break
        if kind in _WITHOUT_LENGTH:
            continue
        if kind in _FRAMES:
            height, width = (
                int.from_bytes(jpeg[i : i + 2], "big") for i in (at + 3, at + 5)
            )
            sizes.append((width, height))
        at += int.from_bytes(jpeg[at : at + 2], "big")
    return sizes[0] if len(sizes) == 1 else None


def picture_path(event_id: int, picture: str | None) -> str | None:
    """Where the poster that a host uploaded is, under /api/pictures/."""
    return picture and f"{event_id}/{picture}"


def is_uploaded(logo_url: str | None) -> bool:
    """Not one from TartanConnect."""
    return "/api/logos/" in (logo_url or "")
