import pathlib
from collections import Counter
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from app.models.dates import dates_of
from app.models.event_occurrence import occurrences_of
from app.models.models import (
    Course,
    Event,
    EventOccurrence,
    GoingDate,
    Organization,
    RecurrenceExdate,
    RecurrenceRule,
    UserSavedEvent,
)
from scraper import classes
from scraper.classes import Section, build, parse, semester_of
from scraper.semester import PITTSBURGH, get_academic_calendar

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
DOHA = "Doha, Qatar"
KIGALI = "Kigali, Rwanda"
HEADER = (
    "<HTML><TITLE> Carnegie Mellon University - Full Schedule Of Classes</TITLE>"
    "<BODY><P><B>Run Date: 28-sep-2026\n<BR><B>Semester: Fall 2026</B><P>"
)


def section(
    section="A",
    days="MWF",
    start="10:00AM",
    end="10:50AM",
    campus=PITTSBURGH,
    course="15122",
    name="Principles",
    semester="Spring_27",
):
    times = classes.parse_time(start), classes.parse_time(end)
    return Section(semester, course, name, section, days, *times, campus)


def listings(*sections):
    ids = {s.course: 1 for s in sections}
    names = ("Lectures", "Recitations")
    return build(list(sections), ids, {name: {1: name} for name in names})


# ---- the page


def page(name):
    return parse((FIXTURES / name).read_text(encoding="utf-8"), "Fall_26")


def test_the_sections_of_a_course():
    sections = page("soc_architecture.html")
    assert {"48026", "48105"} <= {s.course for s in sections}
    assert [s.section for s in sections if s.course == "48105"] == [
        *("Lec", "A", "B", "C", "D", "E")
    ]
    assert all(s.course.isdigit() and s.days != "TBA" for s in sections)
    # Only without a time, so there is nothing for a calendar.
    assert "48051" not in {s.course for s in sections}


def test_a_row_without_a_name_belongs_to_the_one_above():
    rigging = [s for s in page("soc_stage.html") if s.section == "D3"]
    assert [s.course for s in rigging] == ["54152"] * 3
    assert {s.name for s in rigging} == {"Stagecraft: Rigging (3 units)"}


def test_a_page_without_classes_is_refused():
    with pytest.raises(RuntimeError, match="no classes"):
        parse(HEADER, "Fall_26")


def test_the_page_says_its_semester():
    assert semester_of(HEADER) == "Fall_26"
    with pytest.raises(RuntimeError, match="does not say"):
        semester_of("<html></html>")


@pytest.fixture
def posted(mocker):
    """The pages by season, and read() on a day."""
    pages = {}
    mocker.patch.object(
        classes, "fetch", lambda url: mocker.Mock(text=pages[url.split("_")[-1][:-4]])
    )
    mocker.patch.object(classes, "parse", lambda html, semester: [semester])
    pages.update(fall=HEADER, spring=HEADER.replace("Fall 2026", "Spring 2027"))
    return pages


def test_every_semester_that_is_not_over_is_read(posted):
    assert classes.read(date(2026, 11, 20)) == ["Fall_26", "Spring_27"]
    assert classes.read(date(2026, 12, 24)) == ["Spring_27"]


def test_a_semester_that_is_not_posted_yet_is_left_out(posted):
    posted["spring"] = HEADER.replace("Fall 2026", "Spring 2026")
    assert classes.read(date(2026, 9, 1)) == ["Fall_26"]
    # In February it has to be there.
    with pytest.raises(RuntimeError, match="has Spring_26 and not Spring_27"):
        classes.read(date(2027, 2, 1))


def test_it_says_when_the_dates_of_the_next_semester_are_missing():
    with pytest.raises(RuntimeError, match="not known"):
        classes.read(date(2030, 1, 1))


# ---- the events


def test_rows_that_differ_only_in_their_days_are_one_event():
    [listing] = listings(section(days="M"), section(days="W"))
    assert listing.repeats.by_day == ("MO", "WE")


@pytest.mark.parametrize(
    ("name", "days", "evening", "kinds"),
    [
        ("Lec 1", "10:00AM", "07:00PM", ["class", "evening"]),
        # A lab, a class that is always in the evening, and a second time by day.
        ("A", "10:00AM", "07:00PM", ["class", "class"]),
        ("Lec 1", "06:30PM", "07:00PM", ["class", "class"]),
        ("Lec 1", "10:00AM", "05:00PM", ["class", "class"]),
    ],
)
def test_an_evening_beside_a_lecture_by_day_is_no_class(name, days, evening, kinds):
    found = listings(
        section(name, "TR", days, "09:00PM"), section(name, "T", evening, "09:00PM")
    )
    assert [listing.event.kind for listing in found] == kinds


@pytest.mark.parametrize(
    "other",
    [{"campus": DOHA}, {"start": "10:10AM"}, {"section": "B"}],
)
def test_rows_that_differ_in_something_else_are_not(other):
    assert len(listings(section(), section(**other))) == 2


@pytest.mark.parametrize(
    "campus, tz",
    [
        (PITTSBURGH, "America/New_York"),
        ("San Jose, California", "America/Los_Angeles"),
        (DOHA, "Asia/Qatar"),
        ("Somewhere", "America/New_York"),
    ],
)
def test_times_are_those_of_the_campus(campus, tz):
    [listing] = listings(section(campus=campus))
    assert listing.fields["event_timezone"] == tz
    for start in (listing.fields["start_datetime"], listing.repeats.start):
        assert (start.tzinfo, start.hour) == (ZoneInfo(tz), 10)


def test_a_mini_after_the_clocks_change_starts_at_the_same_hour():
    [listing] = listings(section("A4"))
    assert listing.repeats.start.isoformat() == "2027-03-15T10:00:00-04:00"


def categories(*sections):
    found = listings(*(section(name, campus=campus) for name, campus in sections))
    return [listing.fields["category_id"] for listing in found]


def test_a_letter_is_a_recitation_only_next_to_a_lecture_on_its_campus():
    both = [("Lec 1", PITTSBURGH), ("A", PITTSBURGH), ("W", DOHA)]
    assert categories(*both) == ["Lectures", "Recitations", "Lectures"]
    assert set(categories(("A", PITTSBURGH), ("A3", PITTSBURGH))) == {"Lectures"}


# ---- the days


@pytest.mark.parametrize(
    "label, campus, meetings",
    [
        ("Fall_26", PITTSBURGH, {"M": 13, "T": 13, "W": 13, "R": 13, "F": 13}),
        ("Spring_27", PITTSBURGH, {"M": 13, "T": 14, "W": 14, "R": 13, "F": 13}),
        ("Fall_27", PITTSBURGH, {"M": 13, "T": 13, "W": 13, "R": 13, "F": 13}),
        ("Spring_28", PITTSBURGH, {"M": 13, "T": 14, "W": 14, "R": 13, "F": 13}),
        ("Fall_26", DOHA, {"U": 13, "M": 13, "T": 14, "W": 13, "R": 13}),
        # The Qatar PDF heads this semester S-14, M-14, but its minis (7+6 each) and its total of 65 give 13.
        ("Spring_27", DOHA, {"U": 13, "M": 13, "T": 13, "W": 13, "R": 13}),
        ("Fall_26", KIGALI, {"M": 14, "T": 14, "W": 13, "R": 13, "F": 13}),
        ("Spring_27", KIGALI, {"M": 12, "T": 14, "W": 13, "R": 14, "F": 12}),
    ],
)
def test_class_days_match_the_totals_printed_on_the_calendar(label, campus, meetings):
    calendar = get_academic_calendar(label, campus)
    first, last = calendar.section_dates("A")
    days_off = calendar.days_off("15122", time(10))
    days = [first + timedelta(n) for n in range((last - first).days + 1)]
    counts = Counter("MTWRFSU"[day.weekday()] for day in days if day not in days_off)
    assert {letter: counts[letter] for letter in meetings} == meetings


def class_days(label="Spring_27", campus=PITTSBURGH, name="A", **kwargs):
    """The days that the calendar shows for one section."""
    row = section(name, campus=campus, semester=label, **kwargs)
    [listing] = listings(row)
    start, days, until, skip = (
        getattr(listing.repeats, name) for name in ("start", "by_day", "until", "skip")
    )
    event = Event(id=1, **{**listing.fields, "category_id": 1})
    rule = RecurrenceRule(
        frequency="WEEKLY",
        interval=1,
        by_day=list(days),
        start_datetime=start,
        until=until,
    )
    rule.recurrence_exdates = [RecurrenceExdate(exdate=day) for day in skip]
    event.recurrence_rules = [rule]
    rows = occurrences_of(
        event, datetime.combine(start.date(), time(), tzinfo=timezone.utc)
    )
    local = [r["start_datetime"].astimezone(start.tzinfo) for r in rows]
    assert {day.time() for day in local} == {row.start}
    return {day.date() for day in local}


def test_no_class_on_breaks_and_after_the_last_day():
    fall = class_days("Fall_26")
    assert (min(fall), max(fall)) == (date(2026, 8, 24), date(2026, 12, 4))
    off = {date(2026, 9, 7), date(2026, 11, 25), date(2026, 11, 27)}
    off |= {date(2026, 10, d) for d in (12, 14, 16)}
    assert not fall & off

    spring = class_days("Spring_27")
    assert (min(spring), max(spring)) == (date(2027, 1, 20), date(2027, 4, 30))
    assert not spring & {date(2027, 3, d) for d in (8, 10, 12)}
    assert date(2027, 4, 16) not in spring


def test_evening_classes_meet_on_democracy_day():
    election_day = date(2026, 11, 3)
    assert election_day not in class_days("Fall_26", days="TR")
    evening = {"start": "06:30PM", "end": "09:20PM"}
    assert election_day in class_days("Fall_26", days="TR", **evening)


def test_minis_run_for_half_the_semester():
    early, late = class_days(name="A3"), class_days(name="14")
    assert max(early) == date(2027, 3, 5)
    assert min(late) == date(2027, 3, 15)
    assert early | late == class_days(name="Lec 1")


def test_heinz_holds_no_class_on_mini_exam_day():
    assert max(class_days(name="A3", course="94819")) == date(2027, 3, 3)


def test_qatar_follows_its_own_calendar():
    fall = class_days("Fall_26", DOHA, days="UTR")
    assert (min(fall), max(fall)) == (date(2026, 8, 23), date(2026, 12, 3))
    assert date(2026, 11, 26) in fall  # Thanksgiving is a Pittsburgh holiday
    assert date(2026, 10, 13) not in fall
    spring = class_days("Spring_27", DOHA, days="UTR")
    assert (min(spring), max(spring)) == (date(2027, 1, 10), date(2027, 4, 22))
    assert date(2027, 2, 9) not in spring


# ---- in the database


@pytest.fixture
def save(db, agent_run):
    def save(*sections):
        classes.save(db, agent_run("classes"), list(sections))
        db.expire_all()
        return {event.title: event for event in db.query(Event)}

    return save


def test_a_section_without_a_time_is_remembered_until_it_has_one(db, save):
    unknown = section("B")._replace(days="", start=None, end=None)
    assert set(save(section("A"), unknown)) == {"15122 A"}
    course = db.query(Course).one()
    assert course.untimed == {"Spring_27": {"B": PITTSBURGH}}

    assert set(save(section("A"), section("B", days="F"))) == {"15122 A", "15122 B"}
    assert course.untimed is None


def test_a_row_without_a_time_is_read_only_beside_one_with_a_time():
    def row(number, name, label, *times):
        cells = [number, name, "9.0", label, *times, PITTSBURGH]
        return "<tr>" + "".join(f"<td>{cell}</td>" for cell in cells) + "</tr>"

    html = (
        HEADER
        + '<table border="0"><tr><td><b>Course</b></td></tr>'
        + row("11485", "Deep Learning", "A", "F", "08:00AM", "09:20AM")
        + row("", "", "B", "TBA", "", "")
        + row("99500", "Thesis", "A", "TBA", "", "")
        + "</table>"
    )
    found = [
        (s.course, s.section, s.days, s.start is None) for s in parse(html, "Fall_26")
    ]
    assert found == [("11485", "A", "F", False), ("11485", "B", "", True)]


def written(logs):
    return logs.messages[-1]


def test_reading_the_same_again_writes_nothing(db, save, logs):
    sections = page("soc_architecture.html")
    first = {title: event.id for title, event in save(*sections).items()}
    # Their dates are worked out.
    assert db.query(EventOccurrence).count() == 0

    again = save(*sections)

    assert {title: event.id for title, event in again.items()} == first
    assert "0 new, 0 updated, 0 deleted" in written(logs)


def test_a_section_that_moves_keeps_its_row_but_not_its_room(db, save, user_factory):
    event = save(section(days="TR"))["15122 A"]
    id, event.room = event.id, "GHC 4401"
    db.add(UserSavedEvent(user_id=user_factory().id, event_id=id))
    db.flush()

    assert save(section(days="TR", name="New title"))["15122 A"].room == "GHC 4401"
    moved = save(section(days="MW"))["15122 A"]

    assert (moved.id, moved.room) == (id, None)
    weekdays = {date_.start_datetime.weekday() for date_ in dates_of(db)}
    assert weekdays == {0, 2}
    assert db.query(UserSavedEvent).one().event_id == id


def test_a_change_for_one_week_follows_a_class_that_moves(
    db, save, user_factory, monkeypatch
):
    class Monday(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2027, 2, 1, tzinfo=tz)

    monkeypatch.setattr("app.models.event_occurrence.datetime", Monday)
    event = save(section(days="T"))["15122 A"]
    before = [date_.start_datetime for date_ in dates_of(db)]
    tuesday = date(2027, 2, 2)
    db.add(
        GoingDate(
            user_id=user_factory().id, event_id=event.id, day=tuesday, going=False
        )
    )
    db.flush()

    save(section(days="W"))

    assert db.query(GoingDate).one().day == tuesday + timedelta(days=1)
    # Those of the next two weeks say so.
    moved = [
        (date_.moved_from, date_.start_datetime)
        for date_ in dates_of(db)
        if date_.moved_from
    ]
    next_two = [start for start in before if start.date() >= tuesday][:2]
    assert moved == [(start, start + timedelta(days=1)) for start in next_two]


@pytest.mark.parametrize("days", [1, 7, 42])
def test_the_dates_in_between_are_those_of_all_that_are(db, save, days):
    """Also around the night that the clocks change, and for a class that is on at that moment."""
    save(section(days="MTWRF"), section("B", days="T", start="11:30PM", end="11:55PM"))
    every = [(d.event_id, d.start_datetime, d.end_datetime) for d in dates_of(db)]
    for n in range(45, 75):
        first = datetime(2027, 1, 18, 15, 30, tzinfo=timezone.utc) + timedelta(n)
        last = first + timedelta(days)
        assert [
            (d.event_id, d.start_datetime, d.end_datetime)
            for d in dates_of(db, first=first, last=last)
        ] == [date_ for date_ in every if date_[1] < last and date_[2] > first]


def test_another_time_takes_the_room_too(save):
    save(section())["15122 A"].room = "GHC 4401"
    moved = save(section(start="11:00AM", end="11:50AM"))["15122 A"]
    assert moved.room is None
    assert moved.start_datetime.astimezone(ZoneInfo("America/New_York")).hour == 11


def test_sections_with_one_name_are_told_apart_by_their_times(db, save):
    save(section(), section(start="02:00PM", end="02:50PM"))
    hours = {e.start_datetime.hour: e.id for e in db.query(Event)}

    save(section(start="02:00PM", end="03:20PM"), section(), section("B"))

    after = {
        e.start_datetime.hour: e.id for e in db.query(Event).filter_by(title="15122 A")
    }
    assert after == hours


def test_a_section_that_is_gone_is_deleted_even_after_it_began(save):
    save(section(), section("B"))
    assert save(section("B")).keys() == {"15122 B"}


def test_a_page_that_lost_most_classes_deletes_none(save, logs):
    save(*(section(f"{letter}{n}") for letter in "ABCDEFGH" for n in (1, 2, 3, 4)))
    assert len(save(section("A1"))) == 32
    assert any("31 events are missing" in message for message in logs.messages)


def test_another_semester_is_left_alone(db, save):
    save(section(semester="Fall_26"))
    save(section())
    assert {e.semester for e in db.query(Event)} == {"Fall_26", "Spring_27"}
    assert db.query(Course).one().semesters == ["Fall_26", "Spring_27"]


def test_a_course_that_is_not_offered_after_all_loses_the_semester(db, save, logs):
    def offered():
        return {course.course_number: course.semesters for course in db.query(Course)}

    save(section(semester="Fall_26"), section(course="15150", semester="Fall_26"))
    save(section(), section(course="15150")._replace(days="", start=None, end=None))
    save(section())
    assert offered() == {"15122": ["Fall_26", "Spring_27"], "15150": ["Fall_26"]}
    assert db.query(Course).filter_by(course_number="15150").one().untimed is None

    # A list that lost most of its courses is taken for incomplete.
    save(section(), *(section(course=f"152{n}") for n in range(10, 40)))
    save(section())
    assert offered()["15210"] == ["Spring_27"]
    assert any("30 courses are missing" in message for message in logs.messages)


def test_a_course_with_a_new_title_keeps_its_org(db, save):
    org_id = save(section(name="Blockchains"))["15122 A"].org_id
    save(section(name='Fake "News"'), section(course="15150", name="Functional"))

    names = {org.id: org.name for org in db.query(Organization)}
    assert names[org_id] == '15-122 Fake "News"'
    assert set(names.values()) == {'15-122 Fake "News"', "15-150 Functional"}


def test_what_the_staff_wrote_about_a_course_stays(
    db, save, user_factory, admin_factory
):
    org = db.get(Organization, save(section())["15122 A"].org_id)
    org.description = "Office hours are in GHC."
    admin_factory(user=user_factory(), org=org)
    save(section(name="Principles II"))
    assert (org.name, org.description) == (
        "15-122 Principles II",
        "Office hours are in GHC.",
    )
