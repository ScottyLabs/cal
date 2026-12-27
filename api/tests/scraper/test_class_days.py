from datetime import date, timedelta

import pytest

from scraper import semester
from scraper.class_days import calendar_of, check, save
from scraper.semester import DOHA, KIGALI, PITTSBURGH, calendars, terms_ahead
from tests.factories.class_days_factory import posted

CARNIVAL = {date(2026, 4, day) for day in (9, 10, 11, 12)}


def test_the_list_is_right_where_the_table_is_old():
    """In 2026 the Spring Carnival moved by a week."""
    spring = posted(PITTSBURGH, 2025)["Spring_26"]
    assert CARNIVAL <= calendar_of(PITTSBURGH, spring).no_class
    assert not CARNIVAL & calendar_of(PITTSBURGH, spring._replace(entries=[])).no_class


@pytest.mark.parametrize(
    "label, year", [("Fall_25", 2025), ("Fall_26", 2026), ("Spring_27", 2026)]
)
def test_the_table_and_the_list_say_the_same(label, year):
    both = posted(PITTSBURGH, year)[label]
    listed = calendar_of(PITTSBURGH, both._replace(meets=[]))
    assert listed == calendar_of(PITTSBURGH, both._replace(entries=[]))


def test_a_pdf_whose_dates_and_totals_differ_is_refused(logs):
    """Doha wrote "February 1 Wed-Thu" for two days, and Kigali left out a day."""
    _, doha = check(DOHA, posted(DOHA, 2023), date(2023, 9, 1))
    _, kigali = check(KIGALI, posted(KIGALI, 2025), date(2025, 9, 1))
    assert (list(doha), list(kigali)) == (["Fall_23"], ["Fall_25"])
    errors = [r.getMessage() for r in logs.records if r.levelname == "ERROR"]
    assert [error.split(":")[0] for error in errors] == [
        "Class days of Spring_24 in Doha, Qatar",
        "Class days of Spring_26 in Kigali, Rwanda",
    ]


def without(text):
    return lambda entries: [e for e in entries if text not in e[1]]


def moved(text, days):
    return lambda entries: [
        (day + timedelta(days) if text in what else day, what) for day, what in entries
    ]


@pytest.mark.parametrize(
    "change",
    [
        without("First Day of Classes"),
        without("Last Day of Classes"),
        without("Mini-4 Classes Begin"),
        without("Spring Carnival"),
        moved("Mini-3 Last Day", 14),
        # Everything a month later
        moved("", 28),
    ],
)
def test_nonsense_is_refused_and_what_was_known_stays(change, class_days, logs):
    spring = posted(PITTSBURGH, 2026)["Spring_27"]
    broken = spring._replace(entries=change(spring.entries))
    if not any("First Day" in text for _, text in broken.entries):
        broken = broken._replace(meets=[])
    last_year = calendar_of(PITTSBURGH, posted(PITTSBURGH, 2025)["Spring_26"])
    class_days["Spring_26"] = {PITTSBURGH: last_year}
    _, found = check(PITTSBURGH, {"Spring_27": broken}, date(2026, 12, 27))
    assert found == {}
    assert "Class days of Spring_27 in Pittsburgh" in logs.text


def test_what_is_saved_is_known_and_what_is_typed_in_comes_first(
    db, session_factory, agent_run, monkeypatch, class_days
):
    monkeypatch.setattr(semester, "_kept", None)
    monkeypatch.setattr(semester, "get_session", session_factory)
    other = class_days["Spring_27"][KIGALI]
    monkeypatch.setitem(semester.TYPED_IN, "Fall_27", {KIGALI: other})
    today = date(2026, 12, 27)
    found = check(PITTSBURGH, posted(PITTSBURGH, 2027), today)
    save(db, agent_run("class-days"), found)
    db.commit()

    # The process that saved it knows it at once.
    known = calendars()
    assert list(known) == ["Fall_26", "Spring_27", "Fall_27", "Spring_28"]
    assert terms_ahead(today) == ["Spring_27", "Fall_27", "Spring_28"]
    assert known["Fall_27"] == {PITTSBURGH: found[1]["Fall_27"], KIGALI: other}
    # The migration has the semesters of this year as they are read.
    assert known["Fall_26"] == class_days["Fall_26"]
    assert known["Spring_27"] == class_days["Spring_27"]
