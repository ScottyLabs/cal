import json
import pathlib
from datetime import date

import pytest

from app.models.models import AcademicDate
from scraper import academic_dates
from scraper.academic_dates import parse, short_name

FIXTURES = pathlib.Path(__file__).parent / "fixtures"


@pytest.fixture
def feed():
    # Real dates, saved Dec 24 2026.
    return json.loads((FIXTURES / "academic_dates.json").read_text())


def test_the_dates_that_are_for_students(feed):
    dates = {}
    for row in parse(feed):
        dates.setdefault(row["name"], []).append(row["day"])
    assert set(dates) == {
        "University closed",
        "First day of classes",
        "Add deadline",
        "Spring Break",
        "Mini-4 add deadline",
        "Voucher deadline",
    }
    assert dates["Spring Break"] == [date(2027, 3, day) for day in range(8, 13)]
    assert dates["Add deadline"] == [date(2027, 2, 1)]


def test_a_note_is_plain_text(feed):
    [add] = [row for row in parse(feed) if row["name"] == "Add deadline"]
    assert add["note"].startswith("This is the last day your tuition is fully ref")
    assert add["note"].endswith("tuition adjustment, which is not guaranteed.")


def test_a_break_says_that_there_are_no_classes(feed):
    notes = {row["name"]: row["note"] for row in parse(feed)}
    assert notes["Spring Break"] == "No classes."


@pytest.mark.parametrize(
    "title, expected",
    [
        ("Memorial Day; University Closed", "Memorial Day"),
        ("Semester & Mini-5 Classes Begin", "First day of classes"),
        ("Mini-4 Classes Begin", "Mini-4 first day of classes"),
        (
            "Semester and Mini-4 Faculty Course Evaluations Open",
            "Course evaluations open",
        ),
        ("Mini-3 Pass/No Pass & Withdrawal Deadline", "Mini-3 pass/no pass deadline"),
        ("Make Up Final Exams", "Make-up exams"),
        # A new one is shown as it is.
        ("Convocation", "Convocation"),
    ],
)
def test_names_are_short(title, expected):
    assert short_name(title) == expected


def test_an_incomplete_or_empty_feed_is_refused(feed):
    feed["data"].pop()
    with pytest.raises(RuntimeError, match=" of "):
        parse(feed)
    with pytest.raises(RuntimeError, match="no dates"):
        parse({"data": [], "meta": {"total_results": 0}})


def test_what_is_over_stays_and_the_rest_follows_the_feed(db, agent_run, feed, client):
    def save(rows):
        academic_dates.save(db, agent_run("academic-dates"), rows)
        return db.query(AcademicDate).count()

    rows = parse(feed)
    assert save(rows) == len(rows)
    assert save(rows) == len(rows)
    # Later that year: winter is no longer listed, and the voucher deadline was taken down.
    later = [
        row
        for row in rows
        if row["day"] >= date(2027, 2, 1) and row["name"] != "Voucher deadline"
    ]
