from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from scraper.helpers.event import event_identity
from scraper.persistence.supabase_events import (
    match_existing_events,
    sync_semester_events,
)

NEW_YORK = "America/New_York"


def event(title, day, hour, location="Pittsburgh, Pennsylvania", **extra):
    start = datetime(2027, 1, day, hour, tzinfo=ZoneInfo(NEW_YORK))
    end = start + timedelta(minutes=50)
    return {
        "title": title,
        "start_datetime": start,
        "end_datetime": end,
        "event_timezone": NEW_YORK,
        "location": location,
        "_identity": event_identity(1, title, "Spring_27", start, end, location),
        **extra,
    }


def stored(id, *args):
    row = event(*args)
    utc = ZoneInfo("UTC")
    for column in ("start_datetime", "end_datetime"):
        row[column] = row[column].astimezone(utc).isoformat()
    return {**row, "id": id}


def matched_ids(events, existing):
    matched = match_existing_events(events, existing)
    return [matched.get(e["_identity"], {}).get("id") for e in events]


def test_corrected_semester_start_keeps_the_event():
    existing = [stored(1, "15122 A", 12, 9), stored(2, "15122 A", 12, 14)]
    events = [event("15122 A", 19, 14), event("15122 A", 19, 9)]
    assert matched_ids(events, existing) == [2, 1]


def test_moved_class_keeps_the_event_and_a_new_section_has_none():
    existing = [stored(1, "15122 A", 19, 9), stored(2, "15122 A", 19, 14)]
    events = [
        event("15122 A", 19, 11),
        event("15122 A", 19, 14),
        event("15122 B", 19, 9),
    ]
    assert matched_ids(events, existing) == [1, 2, None]


class _Events:
    """Just enough of a supabase table to read stored rows and record writes."""

    def __init__(self, rows):
        self.rows = rows
        self.deleted = []

    def table(self, _name):
        self.data = self.rows
        return self

    def __getattr__(self, _filter):
        return lambda *args, **kwargs: self

    def range(self, first, last):
        self.data = self.rows[first : last + 1]
        return self

    def in_(self, _column, ids):
        self.deleted += ids
        return self

    def execute(self):
        return self


def sync(stored_count, feed_count, **kwargs):
    db = _Events([stored(n, f"15122 {n}", 19, 9) for n in range(stored_count)])
    feed = [event(f"15122 {n}", 19, 9) for n in range(feed_count)]
    sync_semester_events(db, feed, "Spring_27", "https://example.edu", **kwargs)
    return db.deleted


def test_deletes_events_that_left_the_feed():
    assert sync(30, 28) == [28, 29]


def test_reads_past_the_1000_row_page():
    assert sync(1002, 1000) == [1000, 1001]


def test_refuses_to_delete_for_an_incomplete_feed():
    with pytest.raises(RuntimeError, match="30 of the 200"):
        sync(200, 170, max_deleted=29)
    with pytest.raises(RuntimeError, match="41 of the 200"):
        sync(200, 159)
    with pytest.raises(RuntimeError, match="3 of the 30"):
        sync(30, 27, max_deleted=2)
    assert len(sync(30, 5)) == 25
