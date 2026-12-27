import json
import pathlib
from functools import cache

import pytest

from scraper import semester
from scraper.class_days import calendar_of, parse_pdf, parse_pittsburgh
from scraper.semester import DOHA, KIGALI, PITTSBURGH

FIXTURES = pathlib.Path(__file__).parents[1] / "scraper/fixtures/class_days"


def posted(campus, year):
    """What a campus posted for the academic year that begins in this one: real pages, without what is only for staff."""
    if campus == PITTSBURGH:
        feed = FIXTURES / f"pittsburgh_{year}.json"
        table = FIXTURES / f"hub_{year}.xlsx"
        listed = json.loads(feed.read_text()) if feed.exists() else {"data": []}
        return parse_pittsburgh(listed, [table.read_bytes()])
    name = {DOHA: "doha", KIGALI: "kigali"}[campus]
    return parse_pdf((FIXTURES / f"{name}_{year}.txt").read_text())


@cache
def _known():
    return {
        (label, campus): calendar_of(campus, found)
        for campus, year in (
            (PITTSBURGH, 2026),
            (DOHA, 2026),
            (KIGALI, 2026),
            (PITTSBURGH, 2027),
        )
        for label, found in posted(campus, year).items()
    }


def _in_order(item):
    return semester.in_order(item[0][0])


@pytest.fixture(autouse=True)
def class_days(monkeypatch):
    """What is known in December 2026, also without a database."""
    known = {}
    for (label, campus), calendar in sorted(_known().items(), key=_in_order):
        known.setdefault(label, {})[campus] = calendar
    monkeypatch.setattr(semester, "_kept", (float("inf"), known))
    return known
