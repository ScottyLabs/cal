"""Draws a week for an email, as tables: seven columns, with each date where it is on the clock.

It is not a picture. Outlook shows none until someone asks for them, and Gmail would fetch a picture of a schedule from an address without a sign-in, and keep it. Text can also turn dark and be read aloud.
"""

from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import NamedTuple

from app.emails.words import (
    When,
    event_url,
    host_url,
    is_known,
    long_day,
    when,
)
from app.models.models import EventOccurrence
from app.models.schedule_sections import CLASS_SOURCES, for_other_calendars

# As in orgColors.ts.
PALETTE = (
    "#0077ba",
    "#007f82",
    "#e0a100",
    "#00803d",
    "#4b5fa8",
    "#d42a39",
    "#719f94",
    "#941120",
)
HOUR = 26
# Room for a line of text.
LOWEST = 16
LINE = 13
# At least these hours are drawn.
MORNING, EVENING = 9, 17
# Letters that fit beside each other in a day, and in a part of one.
LETTERS = {1: 8, 2: 3}
FEWEST = 2


def _mix(color: str, share: float, other: str) -> str:
    pairs = zip(bytes.fromhex(color[1:]), bytes.fromhex(other[1:]))
    return "#" + "".join(f"{round(a * share + b * (1 - share)):02x}" for a, b in pairs)


class Ink(NamedTuple):
    """The color of a course or club in someone's week, as `host-tint` in globals.css."""

    color: str

    @property
    def name(self) -> str:
        return f"c{self.color[1:]}"

    @property
    def light(self) -> tuple[str, str]:
        """Paper and text."""
        return _mix(self.color, 0.22, "#ffffff"), _mix(self.color, 0.42, "#111216")

    @property
    def dark(self) -> tuple[str, str]:
        return _mix(self.color, 0.38, "#15161a"), _mix(self.color, 0.28, "#ffffff")


def inks(followed: Iterable[int]) -> dict[int, Ink]:
    """As assignOrgColors in orgColors.ts gives them to a browser that has given none before."""
    colors: dict[int, str] = {}
    for id_ in followed:
        own, taken = PALETTE[id_ % len(PALETTE)], set(colors.values())
        free = (color for color in PALETTE if color not in taken)
        colors[id_] = next(free, own) if own in taken else own
    return {id_: Ink(color) for id_, color in colors.items()}


@dataclass
class Block:
    lines: list[str]
    height: int
    ink: Ink
    # All of it, for whoever points at it or listens.
    label: str
    url: str


@dataclass
class Span:
    """A part of a day from its top down: nothing, one block, or several beside each other, each below `gaps` of nothing."""

    height: int
    lanes: list[list["Span | Block"]] = field(default_factory=list)


@dataclass
class Day:
    name: str
    number: int
    all_day: list[Block]
    spans: list[Span | Block]


@dataclass
class Week:
    days: list[Day]
    # [("9", height)]
    hours: list[tuple[str, int]]
    height: int
    inks: list[Ink]
    # The same in words: [("Monday, January 18", ["10 - 10:50 AM, 15-122 Lec 1, DH 2210"])]
    text: list[tuple[str, list[str]]]


def fit(name: str, letters: int, lines: int) -> list[str]:
    """As much of a name as there is room for. "15-122" can break in the middle."""
    if len(name) <= letters:
        return [name]
    found = [""]
    for word in name.replace("-", "- ").split():
        line = found[-1]
        glue = "" if not line or line.endswith("-") else " "
        if line and len(line + glue + word) > letters:
            if len(found) == lines:
                break
            found.append(word[:letters])
        else:
            found[-1] = (line + glue + word)[:letters]
    return [*found[:-1], found[-1].rstrip("-")]


@dataclass
class _Item:
    shown: EventOccurrence
    time: When
    # In minutes of the day it is drawn on.
    start: int
    end: int
    ink: Ink

    @property
    def is_class(self) -> bool:
        return self.shown.event.source_url in CLASS_SOURCES

    @property
    def name(self) -> str:
        host = self.shown.event.org
        return host.name.split(" ")[0] if self.is_class else self.shown.title

    @property
    def words(self) -> str:
        title, place, _ = for_other_calendars(self.shown.event, self.shown)
        known = [place] if place and is_known(place) else []
        return ", ".join([self.time.hours, title, *known])

    @property
    def url(self) -> str:
        return (
            host_url(self.shown.event.org) if self.is_class else event_url(self.shown)
        )

    def block(self, height: int, letters: int) -> Block:
        # Beside another one there is room for "15-122", but not for words.
        is_whole = letters == LETTERS[1] or (self.is_class and letters > FEWEST)
        lines = fit(self.name, letters, max(1, (height - 3) // LINE) if is_whole else 1)
        return Block(lines, height, self.ink, self.words, self.url)


def _clusters(items: list[_Item]) -> list[list[list[_Item]]]:
    """Those that overlap are together, in as many lanes as they need."""
    clusters: list[list[list[_Item]]] = []
    end = -1
    for item in sorted(items, key=lambda item: (item.start, -item.end)):
        if item.start >= end:
            clusters.append([])
        lanes = clusters[-1]
        lane = next((lane for lane in lanes if lane[-1].end <= item.start), None)
        if lane is None:
            lanes.append([item])
        else:
            lane.append(item)
        end = max(end, item.end)
    return clusters


def _stack(
    items: list[_Item], top: int, letters: int, first: int
) -> tuple[list[Span | Block], int]:
    """From `top` down, in pixels, with what is between them. `first`: the minute the week begins at."""
    found: list[Span | Block] = []
    for item in items:
        start = max(top, (item.start - first) * HOUR // 60)
        # A line of nothing keeps two of the same color apart.
        height = max(LOWEST, (item.end - first) * HOUR // 60 - start - 1)
        if start > top:
            found.append(Span(start - top))
        found.append(item.block(height, letters))
        top = start + height
    return found, top


def draw_week(
    monday: date, dates: Iterable[EventOccurrence], colors: dict[int, Ink]
) -> Week | None:
    """None when there is nothing in it. Each date is on the clock of its event."""
    items: dict[date, list[_Item]] = {monday + timedelta(days=n): [] for n in range(7)}
    all_day: dict[date, list[_Item]] = {day: [] for day in items}
    for shown in dates:
        time = when(shown)
        host_id = shown.event.org_id
        ink = colors.get(host_id) or Ink(PALETTE[host_id % len(PALETTE)])
        day = time.start.date()
        start = time.start.hour * 60 + time.start.minute
        length = int((time.end - time.start).total_seconds() // 60)
        item = _Item(shown, time, start, min(24 * 60, start + max(30, length)), ink)
        if time.all_day or length >= 24 * 60:
            last = time.end - timedelta(minutes=1)
            for other, list_ in all_day.items():
                if day <= other <= max(day, last.date()):
                    list_.append(item)
        elif day in items:
            items[day].append(item)
    timed = [item for of_day in items.values() for item in of_day]
    whole = [item for of_day in all_day.values() for item in of_day]
    if not timed and not whole:
        return None

    first = min([MORNING * 60, *(item.start for item in timed)]) // 60
    last = -(-max([EVENING * 60, *(item.end for item in timed)]) // 60)
    days = []
    for day, of_day in items.items():
        spans: list[Span | Block] = []
        top = 0
        for lanes in _clusters(of_day):
            if len(lanes) == 1:
                found, top = _stack(lanes[0], top, LETTERS[1], first * 60)
                spans += found
                continue
            begin = max(top, (lanes[0][0].start - first * 60) * HOUR // 60)
            if begin > top:
                spans.append(Span(begin - top))
            letters = LETTERS.get(len(lanes), FEWEST)
            stacks = [_stack(lane, begin, letters, first * 60) for lane in lanes]
            top = max(end for _, end in stacks)
            spans.append(Span(top - begin, [found for found, _ in stacks]))
        days.append(
            Day(
                f"{day:%a}",
                day.day,
                [item.block(LOWEST, LETTERS[1]) for item in all_day[day]],
                spans,
            )
        )
    text = []
    for day in items:
        of_day = sorted(items[day], key=lambda item: item.start)
        if words := [item.words for item in (*all_day[day], *of_day)]:
            text.append((long_day(day), words))
    return Week(
        days=days,
        hours=[
            (str(hour % 12 or 12), min(2, last - hour) * HOUR)
            for hour in range(first, last, 2)
        ],
        height=(last - first) * HOUR,
        inks=sorted({item.ink for item in (*timed, *whole)}),
        text=text,
    )
