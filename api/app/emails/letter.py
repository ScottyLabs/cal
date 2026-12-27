"""What an email says, and how it looks: letter.html and letter.txt are made from the same Letter."""

from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import NamedTuple

from jinja2 import Environment, FileSystemLoader, StrictUndefined

from app.emails.week import Week

# Flask has no part in this, because the thread that writes emails has no request.
# nosemgrep: python.flask.security.xss.audit.direct-use-of-jinja2.direct-use-of-jinja2
TEMPLATES = Environment(
    loader=FileSystemLoader(Path(__file__).parent),
    autoescape=lambda name: bool(name and name.endswith(".html")),
    undefined=StrictUndefined,
    trim_blocks=True,
    lstrip_blocks=True,
)
# As large as so many letters fit beside each other on a phone.
SIZES = ((5, 92), (8, 64), (11, 48), (20, 32))


class Link(NamedTuple):
    text: str
    url: str


class Picture(NamedTuple):
    url: str
    # Says the same in words.
    alt: str


class Poster(NamedTuple):
    picture: Picture
    url: str
    # Under it.
    note: str


class Row(NamedTuple):
    time: str
    title: Link
    detail: str


@dataclass
class Letter:
    """In the order it is shown. One thing is large: the title with the poster, or `large`."""

    subject: str
    # Beside the subject in a list of emails.
    preview: str
    # Why the person gets it.
    why: str
    title: str | None = None
    # A line above what is large.
    about: str | None = None
    crossed_out: str | None = None
    large: str | None = None
    poster: Picture | None = None
    # The first is bold.
    facts: list[str] = field(default_factory=list)
    map: Picture | None = None
    week: Week | None = None
    # Over the rows.
    rows_title: str | None = None
    rows: list[Row] = field(default_factory=list)
    # Up to three, beside each other.
    posters_title: str | None = None
    posters: list[Poster] = field(default_factory=list)
    # What a person wrote, and who.
    quote: Sequence[str] | None = None
    text: str | None = None
    # After it.
    link: Link | None = None
    # The first is the main one.
    buttons: list[Link] = field(default_factory=list)
    unsubscribe: str | None = None

    @property
    def size(self) -> int:
        letters = len(self.large or "")
        return next((size for most, size in SIZES if letters <= most), 28)

    def render(self) -> dict[str, str]:
        """The columns of an Email."""
        return {
            "subject": " ".join(self.subject.split()),
            "text": TEMPLATES.get_template("letter.txt").render(letter=self),
            "html": TEMPLATES.get_template("letter.html").render(letter=self),
        }
