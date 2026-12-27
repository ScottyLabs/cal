"""Office hours on the web page of a course."""

from datetime import date, datetime

import pytest
from sqlalchemy.orm import sessionmaker

from app.errors.ical import ICalFetchError
from app.models.models import CalendarSource, Event, EventOccurrence
from app.services import ai, course_page, ical
from app.services.calendar_sync import import_calendar
from app.services.public_page import Page
from app.utils.date import DEFAULT_TZ

PAGE = """<html><body><script>var x = 1</script>
<table><tr><td>Mon</td><td>6-9 pm</td></tr></table>
<iframe src="https://calendar.google.com/calendar/embed?src=lectures%40group.calendar.google.com&src=b2hAZ3JvdXAuY2FsZW5kYXIuZ29vZ2xlLmNvbQ"></iframe>
</body></html>"""
HOURS = {
    "days": ["WE", "MO"],
    "start_time": "18:00",
    "end_time": "21:00",
    "location": "GHC 6501",
    "people": "TAs",
}
FOUND = {"semester": "Spring 2027", "office_hours": [HOURS], "calendars": []}
CALENDAR = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Google Inc//Google Calendar 70.9054//EN
BEGIN:VEVENT
UID:lecture
DTSTART;TZID=America/New_York:20270202T100000
DTEND;TZID=America/New_York:20270202T110000
SUMMARY:{first}
END:VEVENT
BEGIN:VEVENT
UID:oh
DTSTART;TZID=America/New_York:20270202T180000
DTEND;TZID=America/New_York:20270202T190000
SUMMARY:{second}
END:VEVENT
END:VCALENDAR"""


@pytest.fixture(autouse=True)
def spring(monkeypatch):
    monkeypatch.setattr(course_page, "upcoming_term", lambda today: "Spring 2027")


@pytest.fixture
def found(monkeypatch):
    """What the AI answers, and what it was asked."""
    asked = []

    def found(**changes):
        def ask(task, content, schema):
            asked.append(content[0]["text"])
            return {**FOUND, **changes}

        monkeypatch.setattr(ai, "ask", ask)
        return asked

    return found


def _says(html=PAGE):
    with pytest.raises(ICalFetchError) as error:
        course_page.read(html)
    return error.value.message


def test_every_week_of_the_semester_with_classes(found):
    asked = found()
    feed, _ = course_page.read(PAGE)
    assert asked == ["Mon | 6-9 pm |\n[calendar 1] [calendar 2]"]
    assert feed.lines == ("Mon, Wed 6 - 9 PM, GHC 6501",)
    [entry] = feed.entries
    # Classes begin on Tuesday, January 19.
    assert entry.fields["start_datetime"] == datetime(
        2027, 1, 20, 18, tzinfo=DEFAULT_TZ
    )
    assert (entry.fields["title"], entry.fields["description"]) == (
        "Office hours",
        "With TAs",
    )
    assert entry.repeats and entry.repeats.by_day == ("MO", "WE")
    assert date(2027, 3, 8) in {day.date() for day in entry.repeats.skip}


def test_a_page_is_read_again_only_when_it_changes(found):
    asked = found()
    _, known = course_page.read(PAGE)
    course_page.read(PAGE.replace("var x = 1", "var x = 2"), known)
    assert len(asked) == 1
    course_page.read(PAGE.replace("6-9", "7-9"), known)
    assert len(asked) == 2


def test_answers_that_make_no_sense_are_left_out(found):
    found(
        office_hours=[
            {**HOURS, "days": []},
            {**HOURS, "days": ["Monday"]},
            {**HOURS, "end_time": "late"},
            "Monday",
            HOURS,
            HOURS,
        ],
        calendars=[0, 9, "x"],
    )
    feed, _ = course_page.read(PAGE)
    assert len(feed.entries) == 1


def test_the_lines_to_check_are_in_the_order_of_a_week(found):
    morning = {**HOURS, "start_time": "11:30", "end_time": "13:00", "location": ""}
    found(office_hours=[{**HOURS, "days": ["TU"]}, {**morning, "days": ["TU"]}, HOURS])
    assert course_page.read(PAGE)[0].lines == (
        "Mon, Wed 6 - 9 PM, GHC 6501",
        "Tue 11:30 AM - 1 PM",
        "Tue 6 - 9 PM, GHC 6501",
    )


def test_past_midnight(found):
    found(office_hours=[{**HOURS, "end_time": "00:30"}])
    fields = course_page.read(PAGE)[0].entries[0].fields
    assert fields["end_datetime"] == datetime(2027, 1, 21, 0, 30, tzinfo=DEFAULT_TZ)


def test_a_page_without_office_hours_or_of_another_semester(found):
    found(office_hours=[])
    assert "Couldn't find office hours" in _says()
    for old in ("Fall 2026", "Summer 2026", "Fall 26", "F26", "Spring 2026"):
        found(semester=old)
        assert f"still shows {old}" in _says()
    for same in ("", "Spring 2027", "spring '27", "S27"):
        found(semester=same)
        assert course_page.read(PAGE)[0].name == "Office hours, Spring 2027"


def test_a_page_that_nobody_checked_has_to_say_its_semester(found):
    found(semester="")
    with pytest.raises(ICalFetchError) as error:
        course_page.read(PAGE, is_checked=False)
    assert "which semester" in error.value.message
    found()
    assert course_page.read(PAGE, is_checked=False)[0].entries


def test_the_ai_does_not_answer(monkeypatch):
    def ask(*_):
        raise ai.Unavailable

    monkeypatch.setattr(ai, "ask", ask)
    assert "Couldn't read this page" in _says()


@pytest.mark.parametrize(
    ("first", "second", "titles"),
    [
        ("Lecture", "OH with Ana", ["OH with Ana"]),
        ("Ana", "Ben", ["Office hours", "Office hours"]),
    ],
)
def test_office_hours_in_a_calendar_on_the_page(
    found, monkeypatch, first, second, titles
):
    found(office_hours=[], calendars=[2])
    links = []

    def fetch(url):
        links.append(url)
        return Page(
            url, 200, "text/calendar", CALENDAR.format(first=first, second=second)
        )

    monkeypatch.setattr(ical, "fetch", fetch)
    feed, _ = course_page.read(PAGE)
    assert [entry.fields["title"] for entry in feed.entries] == titles
    assert links == [
        "https://calendar.google.com/calendar/ical/oh@group.calendar.google.com/public/basic.ics"
    ]


@pytest.fixture
def linked(
    db,
    monkeypatch,
    calendar_source_factory,
    category_factory,
    org_factory,
):
    """Links a page, and returns what a sync makes of it."""
    sessions = sessionmaker(
        bind=db.connection(), join_transaction_mode="create_savepoint"
    )
    page = Page("https://course.test", 200, "text/html; charset=utf-8", PAGE)
    monkeypatch.setattr("app.services.ical.get_public", lambda url: page)
    monkeypatch.setattr("app.services.calendar_sync.get_session", sessions)

    def linked(type):
        org = org_factory(name="15-213 Systems", type=type)
        category = category_factory(org_id=org.id)
        id = calendar_source_factory(org=org, category=category).id
        db.commit()

        def sync():
            import_calendar(id)
            db.expire_all()
            return db.get_one(CalendarSource, id)

        return sync

    return linked


def test_office_hours_follow_the_page(db, found, linked):
    asked = found()
    sync = linked("COURSE")
    source = sync()
    assert (source.last_sync_status, source.last_error) == ("ok", None)
    event = db.query(Event).filter_by(calendar_source_id=source.id).one()
    dates = db.query(EventOccurrence).filter_by(event_id=event.id).count()
    assert dates > 20
    id = event.id

    sync()
    assert len(asked) == 1
    assert db.query(Event).filter_by(calendar_source_id=source.id).one().id == id

    # An old page does not take away what is there.
    source.page = None
    db.commit()
    found(semester="Fall 2026")
    assert sync().last_sync_status == "error"
    assert db.query(Event).filter_by(calendar_source_id=source.id).count() == 1


def test_the_page_of_a_club_is_not_a_calendar(found, linked):
    asked = found()
    assert linked("CLUB")().last_error == "This link opens a web page, not a calendar."
    assert asked == []
