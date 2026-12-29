"""The poster of an event and the logo of a club."""

import hashlib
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


# As many as the web app can draw: utils/poster.ts.
POSTERS = 32


def poster_of(title: str, series: str, picked: int | None) -> int | None:
    """Which of our posters a date has: the one that the host `picked`, or the one that follows from its title, for which it is None. On a date with a name of its own it follows from the title of the `series`, as in posterNumber() of the web app."""
    if picked is not None or title == series:
        return picked
    number = 7
    for letter in series:
        number = (number * 31 + ord(letter)) % 2**32
    return number % POSTERS


def picture_path(event_id: int, picture: str | None) -> str | None:
    """Where the poster that a host uploaded is, under /api/pictures/."""
    return picture and f"{event_id}/{picture}"


_KINDS = {b"\xff\xd8\xff": "jpeg", b"\x89PNG\r\n": "png", b"GIF8": "gif"}


def kind_of(picture: bytes) -> str | None:
    """By its first bytes, whatever it is called. Nothing for what we do not show, like an SVG, which can have scripts."""
    return next((k for start, k in _KINDS.items() if picture.startswith(start)), None)


def copy_name(source: str) -> str:
    """In the address of a copy of the logo that was there. It says which one it is a copy of, so that nobody asks for that again."""
    return f"copy-{hashlib.sha256(source.encode()).hexdigest()[:16]}"


def keeps_logo(logo_url: str | None, source: str) -> bool:
    """Whether the logo at `source` is not for this org: its people uploaded one, or it has a copy of that already."""
    ours = (logo_url or "").partition("/api/logos/")[2].partition("/")[2]
    return bool(ours) and (
        not ours.startswith("copy-") or ours.startswith(f"{copy_name(source)}.")
    )
