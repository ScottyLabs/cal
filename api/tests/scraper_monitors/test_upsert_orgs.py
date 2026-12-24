import pytest

from scraper.persistence.supabase_org_course import (
    ensure_group_orgs,
    upsert_course_orgs,
    upsert_orgs,
)


class _Result:
    def __init__(self, data):
        self.data = data


class _Table:
    """Minimal stand-in for a supabase table that stores upserted rows."""

    def __init__(self, drop=None, rows=()):
        self._drop = drop or set()
        self.rows = {row["id"]: row for row in rows}
        self._next_id = 1000
        self._result = []

    def upsert(self, rows, on_conflict=None):
        self._result = []
        for row in rows:
            if row["name"] in self._drop:
                continue
            old = next(
                (r for r in self.rows.values() if r[on_conflict] == row[on_conflict]),
                {"id": self._next_id},
            )
            self._next_id += 1
            self.rows[old["id"]] = {**old, **row}
            self._result.append(self.rows[old["id"]])
        return self

    def select(self, _columns):
        return self

    def in_(self, column, values):
        self._result = [r for r in self.rows.values() if r[column] in values]
        return self

    def execute(self):
        return _Result(self._result)


class _DB:
    def __init__(self, organizations, courses=None):
        self._tables = {"organizations": organizations, "courses": courses}

    def table(self, name):
        return self._tables[name]


def test_titles_with_double_quotes_map_to_ids():
    orgs = {
        ("79355", "Fall_26"): {
            "name": '79-355 Fake News: "Truth" in the History of American Journalism'
        },
        ("15122", "Fall_26"): {"name": "15-122 Principles of Imperative Computation"},
    }
    result = upsert_orgs(_DB(_Table()), orgs)
    assert set(result) == set(orgs)
    assert len(set(result.values())) == 2


def test_missing_row_fails_loudly():
    orgs = {
        ("15122", "Fall_26"): {"name": "15-122 Principles of Imperative Computation"}
    }
    table = _Table(drop={"15-122 Principles of Imperative Computation"})
    with pytest.raises(RuntimeError, match="returned no row"):
        upsert_orgs(_DB(table), orgs)


def test_club_orgs_are_keyed_by_name():
    orgs = {"ScottyLabs": {"name": "ScottyLabs", "type": "CLUB"}}
    organizations = _Table(rows=[{"id": 7, "name": "ScottyLabs"}])
    assert upsert_orgs(_DB(organizations), orgs) == {"ScottyLabs": 7}


def test_hosts_are_found_by_group_and_the_unlisted_get_an_org():
    url = "https://tartanconnect.cmu.edu/club_signup?club_id="
    organizations = _Table(
        rows=[
            {"id": 7, "name": "Renamed", "type": "CLUB", "join_url": f"{url}10"},
            {"id": 8, "name": "SASC", "type": "DEPARTMENT", "join_url": None},
        ]
    )
    names = {"10": "Old Name", "69001": "First Year Orientation"}

    ids = ensure_group_orgs(_DB(organizations), names)

    assert ids["10"] == 7
    assert organizations.rows[7]["type"] == "CLUB"
    assert organizations.rows[ids["69001"]] == {
        "name": "First Year Orientation",
        "type": "GROUP",
        "join_url": f"{url}69001",
        "id": ids["69001"],
    }


def test_new_title_renames_the_org_of_the_course():
    organizations = _Table(
        rows=[{"id": 7, "name": "15-435 Foundations of Blockchains"}]
    )
    courses = _Table(rows=[{"id": 1, "course_number": "15435", "org_id": 7}])
    orgs = {
        ("15435", "Spring_27"): {"name": "15-435 Distributed Systems"},
        ("15436", "Spring_27"): {"name": "15-436 New Course"},
    }
    ids = upsert_course_orgs(_DB(organizations, courses), orgs)
    assert ids[("15435", "Spring_27")] == 7
    assert {id: row["name"] for id, row in organizations.rows.items()} == {
        7: "15-435 Distributed Systems",
        ids[("15436", "Spring_27")]: "15-436 New Course",
    }
