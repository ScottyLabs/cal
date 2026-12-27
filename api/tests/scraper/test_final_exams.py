import pathlib
from dataclasses import replace
from datetime import date, datetime, timedelta

import pytest

from app.models.models import Course, Event, EventOccurrence, GoingDate
from app.models.schedule_sections import EXAMS_URL, SOC_SOURCE_URL
from app.utils.date import DEFAULT_TZ
from scraper import final_exams, semester
from scraper.final_exams import Exam, parse, room, save
from scraper.semester import PITTSBURGH

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
DOHA = "Doha, Qatar"
ROW = "15122 1 PRIN IMPRTV COMPTATN Monday, May 3, 2027 01:00pm - 04:00pm In Person TEP 1403 DOE JANE (jdoe)"


def text(name):
    """Lines of the real PDF as pypdf reads them, with other names for the people."""
    return (FIXTURES / f"final_exams_{name}.txt").read_text()


@pytest.fixture(autouse=True)
def past_semesters(monkeypatch):
    calendar = semester.CALENDARS["Fall_26"][PITTSBURGH]
    for label, last_day in (
        ("Fall_23", date(2023, 12, 8)),
        ("Fall_24", date(2024, 12, 6)),
        ("Spring_26", date(2026, 4, 24)),
    ):
        past = {PITTSBURGH: replace(calendar, last_day=last_day)}
        monkeypatch.setitem(semester.CALENDARS, label, past)


def at(*when):
    return datetime(*when, tzinfo=DEFAULT_TZ)


def rooms(name):
    return {(exam.course, exam.section): exam.room for exam in parse(text(name))}


# ---- the PDF


def test_exams_with_their_rooms():
    exams = parse(text("fall_2024"))
    assert {exam.semester for exam in exams} == {"Fall_24"}
    systems = next(exam for exam in exams if exam.course == "70208")
    assert systems == Exam(
        *("Fall_24", "70208", "1"),
        at(2024, 12, 15, 13),
        at(2024, 12, 15, 16),
        "TEP 2700",
    )
    found = rooms("fall_2024")
    assert found["15112", "2"] == "WEH 7500, DH A302, 1212, 1211"
    assert found["15122", "2"] == "CUC McConomy"
    assert found["15826", "A"] == "Remote"
    # Not a number and not a letter.
    assert found["15795", "QQ"] == "PH 126A"


def test_what_is_canceled_or_to_take_home_is_no_exam():
    fall, spring = rooms("fall_2024"), rooms("spring_2026")
    assert not {course for course, _ in fall} & {"15472", "24101", "05499", "39618"}
    assert not {course for course, _ in spring} & {"82343", "11797", "24311"}
    assert {s for course, s in spring if course == "70340"} == {"B", "C", "E"}


def test_a_room_that_is_not_assigned_is_not_known():
    assert set(rooms("spring_2026").values()) == {None}


def test_dates_without_a_year():
    exams = parse(text("fall_2023"))
    assert exams[0].start == at(2023, 12, 12, 13)
    assert {exam.semester for exam in exams} == {"Fall_23"}
    # A date is only believed when it is on that weekday.
    wrong = ROW.replace("Monday, May 3, 2027", "Tuesday, May 3")
    with pytest.raises(RuntimeError, match="Could not read 1 of 2"):
        parse(f"{ROW}\n{wrong}")


@pytest.mark.parametrize("name", ["not_posted", "summer_2026"])
def test_nothing_before_the_schedule_is_there(name):
    assert parse(text(name)) == []


def test_nothing_of_a_semester_that_the_calendar_does_not_have():
    assert parse(ROW.replace("Monday, May 3, 2027", "Tuesday, May 3, 2033")) == []


def test_what_the_letters_look_like():
    # A ligature, and the dash of some semesters.
    assert parse("Semester \ufb01nal exams will be posted by Monday, March 1") == []
    [exam] = parse(ROW.replace(" - ", " \u2010 "))
    assert (exam.start, exam.end) == (at(2027, 5, 3, 13), at(2027, 5, 3, 16))


@pytest.mark.parametrize(
    "pdf",
    [
        "Final exams",
        # A line in two parts.
        ROW.replace("TATN ", "TATN\n"),
        ROW.replace("01:00pm - 04:00pm", "1300 - 1600"),
        ROW + "\n" + ROW.replace("04:00pm", "12:00pm"),
        # A few of many are left out, but not this many.
        "\n".join([ROW] * 20 + [ROW.replace("pm", "")]),
    ],
)
def test_a_pdf_that_is_hard_to_read_is_refused(pdf):
    with pytest.raises(RuntimeError):
        parse(pdf)


def test_one_line_of_many_that_cannot_be_read_is_left_out(logs):
    assert len(parse("\n".join([ROW] * 60 + [ROW.replace("pm", "")]))) == 60
    assert "Could not read 1 of 61 exams" in logs.text


@pytest.mark.parametrize(
    ("written", "shown"),
    [
        ("In Person PH226A-PH 226B DOE JANE (jdoe)", "PH 226A, 226B"),
        ("In Person B23 109-118 DOE JANE (jdoe)", "B23 109, 118"),
        ("In Person MM 103 - MM A14 DOE JANE (jdoe)", "MM 103, A14"),
        ("In Person TEP 3801 (changed from GHC 4215) DOE JANE (jdoe)", "TEP 3801"),
        ("In Person HL 106B (Studio A) ROE TAI-SING (troe)", "HL 106B (Studio A)"),
        ("In Person CUC Rangos 2 & 3 DOE JANE (jdoe)", "CUC Rangos 2, 3"),
        ("In Person Hamburg Hall Rotunda DOE JANE (jdoe)", "Hamburg Hall Rotunda"),
        ("In Person Remote DOE JANE (jdoe)", "Remote"),
        ("Remote TBD DOE JANE (jdoe)", "Remote"),
        ("In Person TBA DOE JANE (jdoe), ROE JOHN (jroe)", None),
        ("In Person TBA TBA", None),
        ("In Person In Person DOE JANE (jdoe)", None),
        ("In Person", None),
        ("", None),
        ("In Person TEP 1403", "TEP 1403"),
        # Whoever teaches it is never the place.
        ("In Person TEP 1403 Jane Doe", None),
    ],
)
def test_rooms(written, shown):
    assert room(written) == shown


def test_the_pdf_is_read_as_text(mocker):
    pdf = mocker.patch.object(final_exams, "PdfReader")
    page = mocker.Mock(**{"extract_text.return_value": ROW})
    pdf.return_value.pages = [page, page]
    fetch = mocker.patch.object(final_exams, "fetch")
    fetch.return_value.content = b"%PDF"
    assert len(final_exams.read(date(2027, 3, 2))) == 2
    fetch.assert_called_once_with(EXAMS_URL)


# ---- the events


@pytest.fixture
def add_course(db, org_factory, event_factory):
    def add(number, *sections, campus=PITTSBURGH, **more):
        org = org_factory(name=f"{number[:2]}-{number[2:]} Principles", type="COURSE")
        course = Course(
            course_number=number, course_name="Principles", org_id=org.id, **more
        )
        db.add(course)
        for name in sections:
            name, _, place = name.partition("@")
            event_factory(
                org=org,
                title=f"{number} {name}",
                semester="Spring_27",
                location=place or campus,
                source_url=SOC_SOURCE_URL,
            )
        db.flush()
        return org

    return add


@pytest.fixture
def read(db, agent_run):
    """Saves what these lines say: "15122 1", with the day of May, the hour and the rooms."""

    def save_them(*rows):
        exams = [
            Exam(
                "Spring_27",
                *(course, section),
                at(2027, 5, day, hour),
                at(2027, 5, day, hour + 3),
                place,
            )
            for course, section, day, hour, place in rows
        ]
        save(db, agent_run("final-exams"), exams)
        db.expire_all()
        return {e.title: e for e in db.query(Event).filter_by(source_url=EXAMS_URL)}

    return save_them


def test_an_exam_is_an_event_of_its_course(db, add_course, read):
    org = add_course("15122", "Lec 1", "Lec 2", "A", "B")
    events = read(("15122", "1", 3, 13, "TEP 1403"), ("15122", "2", 3, 13, "TEP 1403"))
    [exam] = events.values()
    assert exam.title == "15122 Final exam"
    assert (exam.org_id, exam.semester, exam.category.name) == (
        *(org.id, "Spring_27", "Exams"),
    )
    assert (exam.start_datetime, exam.end_datetime) == (
        at(2027, 5, 3, 13),
        at(2027, 5, 3, 16),
    )
    # The rooms are only for people who are signed in, as those of classes.
    assert (exam.location, exam.room) == (PITTSBURGH, "TEP 1403")
    [occurrence] = db.query(EventOccurrence).filter_by(event_id=exam.id)
    assert "TEP" not in occurrence.location


@pytest.mark.parametrize(
    ("sections", "named", "of"),
    [
        # The one lecture of a course has no number in the Schedule of Classes.
        (["Lec", "A", "B"], ["1"], ""),
        (["Lec 1", "Lec 2", "A"], ["2"], " Lec 2"),
        (["Lec 1", "Lec 2", "A"], ["2", "1"], ""),
        (["Lec", "A"], ["A"], ""),
        (["A", "B", "C"], ["C", "A"], " A, C"),
        (["A", "B"], [None], ""),
        (["1", "2"], ["1"], " 1"),
        # An exam of the campus of a section, for everyone there.
        (["Lec 1", "Lec 2", "A", f"W@{DOHA}"], ["W"], ""),
    ],
)
def test_whose_exam_it_is(add_course, read, sections, named, of):
    add_course("15122", *sections)
    events = read(*(("15122", label, 3, 13, None) for label in named))
    assert set(events) == {f"15122 Final exam{of}"}


def test_lectures_in_other_rooms_or_at_another_time_have_their_own(add_course, read):
    add_course("03121", "A", "B")
    add_course("15122", "Lec 1", "Lec 2", "A", f"W@{DOHA}")
    events = read(
        ("03121", "A", 3, 9, "PH 100"),
        ("03121", "B", 4, 17, "PH 100"),
        ("15122", "1", 3, 13, "GHC 4401"),
        ("15122", "2", 3, 13, "CUC McConomy"),
        ("15122", "W", 3, 13, None),
    )
    assert {title: (e.location, e.room) for title, e in events.items()} == {
        "03121 Final exam A": (PITTSBURGH, "PH 100"),
        "03121 Final exam B": (PITTSBURGH, "PH 100"),
        "15122 Final exam Lec 1": (PITTSBURGH, "GHC 4401"),
        "15122 Final exam Lec 2": (PITTSBURGH, "CUC McConomy"),
        "15122 Final exam": (DOHA, None),
    }


def test_a_section_whose_time_is_not_known_has_an_exam(add_course, read):
    add_course("15122", "A", untimed={"Spring_27": {"B": PITTSBURGH}})
    assert set(read(("15122", "B", 3, 13, None))) == {"15122 Final exam B"}


def test_a_changed_exam_stays_the_same_and_a_withdrawn_one_goes(
    db, add_course, read, user_factory
):
    add_course("15122", "Lec 1", "Lec 2")
    add_course("21127", "Lec")
    lecture, other = ("15122", "1"), ("15122", "2")
    maths = ("21127", "1", 6, 9, None)
    before = read((*lecture, 3, 13, None), (*other, 3, 13, None), maths)
    exam = before["15122 Final exam"].id
    user = user_factory()
    db.add(GoingDate(user_id=user.id, event_id=exam, day=date(2027, 5, 3), going=False))
    db.flush()

    after = read((*lecture, 4, 9, "TEP 1403"), (*other, 4, 9, "TEP 1403"))
    assert {title: e.id for title, e in after.items()} == {"15122 Final exam": exam}
    [moved] = after.values()
    assert (moved.start_datetime, moved.room) == (at(2027, 5, 4, 9), "TEP 1403")
    assert not db.query(GoingDate).one().going

    # The lectures get rooms of their own, and one of them keeps the event.
    split = read((*lecture, 4, 9, "TEP 1403"), (*other, 4, 9, "PH 100"))
    assert set(split) == {"15122 Final exam Lec 1", "15122 Final exam Lec 2"}
    assert exam in {e.id for e in split.values()}

    # The PDF is of the next semester now, or says when that is posted.
    assert {e.id for e in read().values()} == {e.id for e in split.values()}


def test_classes_and_exams_leave_each_other_alone(db, add_course, read):
    add_course("15122", "Lec", "A")
    read(("15122", "1", 3, 13, None))
    assert {e.title for e in db.query(Event).filter_by(source_url=SOC_SOURCE_URL)} == {
        "15122 Lec",
        "15122 A",
    }


def test_exams_that_match_no_section_are_left_out(add_course, read, logs):
    add_course("15122", "Lec", "A")
    known = ("15122", "1", 3, 13, None)
    assert set(read(known, ("99999", "A", 3, 13, None))) == {"15122 Final exam"}
    assert "No such section: 99999 A" in logs.text
    # Many of them mean that the PDF or the classes are read wrong.
    with pytest.raises(RuntimeError, match="2 of 3 exams have no section"):
        read(known, *((("15122", label, 3, 13, None)) for label in ("8", "Z")))


def test_a_semester_has_its_exams_until_two_weeks_after_its_classes():
    last = semester.CALENDARS["Spring_27"][PITTSBURGH].last_day
    assert date(2027, 5, 11) - last < timedelta(days=14)
