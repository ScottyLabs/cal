"""What hosts do to a series, one thing after the other in any order: every date is where it should be, and everyone goes where they went."""

# ruff: noqa: F401, F811

import random
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

import pytest

from app.utils.date import DEFAULT_TZ

from ..conftest import BOB
from .test_dates import cancel, change, series
from .test_hosting import WEEK, api, at, edit, go, host, hosted
from .test_signups import SOON, A, B, C, times

DAY = timedelta(days=1)


@dataclass
class Date:
    """One of its dates, as someone who only knows what was done would expect it."""

    usual: datetime
    start: datetime
    going: set[str] = field(default_factory=set)

    @property
    def day(self) -> date:
        return self.start.date()


def move(start: datetime, days: int, hour: int) -> datetime:
    return datetime.combine(
        start.date() + days * DAY, start.time(), DEFAULT_TZ
    ).replace(hour=hour)


@pytest.mark.parametrize("seed", range(5))
def test_a_story(series, change, cancel, edit, go, api, seed):
    chance = random.Random(seed)
    event_id = series()
    dates = [Date(at(SOON + n * WEEK), at(SOON + n * WEEK)) for n in range(6)]
    everyone = {"sub-0": A, "sub-1": B, "sub-2": C}

    def on_calendar(user):
        """{start: the id of the event, and whether they go}"""
        found = {}
        for first in (SOON - DAY, SOON + 29 * DAY):
            path = f"/calendar?start={first}&end={first + 30 * DAY}"
            for one in api("GET", path, user).json:
                if not one.get("canceled"):
                    start = datetime.fromisoformat(one["start"]).astimezone(DEFAULT_TZ)
                    found[start] = one["event_id"], one["going"]
        return found

    for name, user in everyone.items():
        some = chance.sample(dates, 2)
        if comes_always := chance.random() < 0.5:
            go(user, event_id)
        for one in some:
            go(user, event_id, one.day, going=not comes_always)
        for one in dates:
            if (one in some) != comes_always:
                one.going.add(name)

    told = []
    for _ in range(6):
        one = chance.choice(dates)
        ids = {start: id_ for start, (id_, _) in on_calendar(A).items()}
        later = [d for d in dates if d.usual >= one.usual and d.start >= one.start]
        days, hour = chance.choice((0, 0, 1, 2, -1)), chance.choice((18, 12, 20))
        start = move(one.start, days, hour)
        what = chance.choice(("one", "one", "later", "later", "cancel", "cancel later"))
        told.append((what, str(one.start), str(start)))
        if what == "cancel":
            cancel(ids[one.start], one.day, only=True)
            dates.remove(one)
        elif what == "cancel later" and len(later) < 3:
            cancel(ids[one.start], one.day, only=False)
            dates = [d for d in dates if d not in later]
        elif what == "one" and start.date() not in {d.day for d in dates if d != one}:
            change(ids[one.start], one.day, only=True, **times(start))
            one.start = start
        elif what == "later" and (not days or all(d.usual == d.start for d in dates)):
            change(ids[one.start], one.day, only=False, **times(start))
            weekday = one.start.weekday()
            is_new_hour = hour != one.start.hour
            for each in later:
                its_hour = hour if is_new_hour else each.usual.hour
                # A date that was moved to a Thursday says nothing of the Tuesdays.
                its_days = days if each.usual.weekday() == weekday else 0
                moved = move(each.usual, its_days, its_hour)
                if each.start == each.usual:
                    each.start = moved
                each.usual = moved
            one.start = start
        for name, user in everyone.items():
            shown = {start: goes for start, (_, goes) in on_calendar(user).items()}
            assert shown == {d.start: name in d.going for d in dates}, told
        if not dates:
            break
