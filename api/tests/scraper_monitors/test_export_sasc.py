import datetime as dt
import pathlib
from types import SimpleNamespace

import pytest

from scraper.monitors.academic.supplemental_instruction import SI_URL, parse_si_page
from scraper.persistence import api_occurrences, supabase_writer
from scraper.scripts.sasc import export_schedule

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
MID_SEMESTER = dt.date(2026, 10, 1)


class FakeSupabase:
    """Tables as lists of dicts, with the few query methods the export uses."""

    def __init__(self):
        self.rows = {}
        self.next_id = 1

    def table(self, name):
        return _Query(self, self.rows.setdefault(name, []))


class _Query:
    def __init__(self, db, rows):
        self.db = db
        self.rows = rows
        self.filters = []
        self.run = self._matching

    def _matching(self):
        return [dict(r) for r in self.rows if all(f(r) for f in self.filters)]

    def select(self, columns):
        return self

    def eq(self, column, value):
        self.filters.append(lambda r: r[column] == value)
        return self

    def in_(self, column, values):
        self.filters.append(lambda r: r[column] in values)
        return self

    def order(self, column):
        return self

    def range(self, first, last):
        rows = self.run
        self.run = lambda: rows()[first : last + 1]
        return self

    def insert(self, rows):
        return self.upsert(rows, on_conflict=None)

    def upsert(self, rows, on_conflict=None, returning=None):
        rows = rows if isinstance(rows, list) else [rows]
        key = on_conflict.split(",") if on_conflict else ["id"]

        def run():
            stored = []
            for row in rows:
                old = next(
                    (r for r in self.rows if all(r[k] == row.get(k) for k in key)), None
                )
                if old is None:
                    old = {"id": self.db.next_id}
                    self.db.next_id += 1
                    self.rows.append(old)
                old.update(row)
                stored.append(dict(old))
            return stored

        self.run = run
        return self

    def update(self, values):
        def run():
            rows = [r for r in self.rows if all(f(r) for f in self.filters)]
            for row in rows:
                row.update(values)
            return rows

        self.run = run
        return self

    def delete(self):
        def run():
            gone = self._matching()
            self.rows[:] = [r for r in self.rows if r not in gone]
            return gone

        self.run = run
        return self

    def execute(self):
        return SimpleNamespace(data=self.run())


@pytest.fixture
def db(monkeypatch):
    fake = FakeSupabase()
    monkeypatch.setenv("API_BASE_URL", "http://api.test")
    monkeypatch.setattr(supabase_writer, "_supabase", fake)
    monkeypatch.setattr(api_occurrences, "regenerate_occurrences", lambda url, ids: [])
    return fake


@pytest.fixture
def schedule():
    return parse_si_page((FIXTURES / "sasc_si_fall_2026.html").read_text())


def export(schedule, today=MID_SEMESTER):
    export_schedule(schedule, "SI", SI_URL, today=today)


def event_ids(db):
    return {
        (e["title"], e["start_datetime"], e["location"]): e["id"]
        for e in db.rows.get("events", [])
    }


def test_rerun_keeps_event_ids(db, schedule):
    export(schedule)
    first = event_ids(db)
    export(schedule)

    assert len(first) == len(schedule.sessions)
    assert event_ids(db) == first
    assert len(db.rows["recurrence_rules"]) == len(first)
    assert [o["name"] for o in db.rows["organizations"]] == ["SASC"]
    assert len(db.rows["categories"]) == 4


def test_a_session_taken_off_the_page_is_deleted_and_the_rest_keep_their_ids(
    db, schedule
):
    export(schedule)
    before = event_ids(db)
    export(schedule._replace(sessions=schedule.sessions[1:]))

    after = event_ids(db)
    assert len(after) == len(before) - 1
    assert after.items() <= before.items()


def test_a_page_that_lost_most_sessions_deletes_nothing(db, schedule):
    export(schedule)
    before = event_ids(db)

    with pytest.raises(RuntimeError, match="8 of the 9 stored"):
        export(schedule._replace(sessions=schedule.sessions[:1]))
    assert event_ids(db) == before


def test_a_session_that_moves_rooms_keeps_its_id(db, schedule):
    export(schedule)
    before = {e["id"] for e in db.rows["events"]}
    moved = schedule.sessions[0]._replace(location="POS 282")
    export(schedule._replace(sessions=[moved, *schedule.sessions[1:]]))

    assert {e["id"] for e in db.rows["events"]} == before
    assert "POS 282" in {
        e["location"] for e in db.rows["events"] if e["title"] == "SI 03121"
    }


def test_an_unreadable_row_fails_the_run_and_deletes_nothing(db, schedule):
    unreadable = schedule._replace(unreadable=["03121 Mondays @ TBA"])
    with pytest.raises(RuntimeError, match="are saved, but .* 03121 Mondays @ TBA"):
        export(unreadable)
    before = event_ids(db)
    assert len(before) == len(schedule.sessions)

    # The unreadable row may be the missing session.
    with pytest.raises(RuntimeError, match="1 of the 9 stored"):
        export(unreadable._replace(sessions=schedule.sessions[1:]))
    assert event_ids(db) == before


def test_empty_schedule_is_refused(db, schedule):
    export(schedule)
    before = event_ids(db)
    with pytest.raises(RuntimeError, match="0 SI sessions"):
        export(schedule._replace(sessions=[]))
    assert event_ids(db) == before


def test_last_semesters_page_writes_nothing(db, schedule):
    export(schedule, today=dt.date(2026, 12, 23))
    export(schedule, today=dt.date(2027, 1, 11))
    assert db.rows == {}


def test_next_semester_leaves_last_semesters_sessions_alone(db, schedule):
    export(schedule)
    fall = event_ids(db)
    export(schedule._replace(semester="Spring_27"), today=dt.date(2027, 1, 11))

    both = event_ids(db)
    assert len(both) == 2 * len(fall)
    assert fall.items() <= both.items()
