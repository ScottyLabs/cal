from collections import Counter
from datetime import date, datetime, time, timedelta, timezone

import pytest

from app.models.event_occurrence import _build_occurrence_rows
from app.models.models import Event, RecurrenceExdate, RecurrenceRule
from scraper.helpers.semester import PITTSBURGH, get_academic_calendar
from scraper.models import ScheduleOfClasses
from scraper.transforms.soc_events import build_events_and_rrules

DOHA = "Doha, Qatar"
KIGALI = "Kigali, Rwanda"


@pytest.mark.parametrize(
    "label, campus, meetings",
    [
        ("Fall_26", PITTSBURGH, {"M": 13, "T": 13, "W": 13, "R": 13, "F": 13}),
        ("Spring_27", PITTSBURGH, {"M": 13, "T": 14, "W": 14, "R": 13, "F": 13}),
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


def occurrence_days(
    label="Spring_27",
    location=PITTSBURGH,
    section="A",
    days="MWF",
    start="10:00AM",
    end="10:50AM",
    course_num="15122",
):
    """The local class days the API generates for one exported section."""
    calendar = get_academic_calendar(label, location)
    first, last = calendar.section_dates(section)
    soc = ScheduleOfClasses(
        id=None,
        course_num=course_num,
        course_name="Course",
        lecture_section=section,
        lecture_days=days,
        lecture_time_start=start,
        lecture_time_end=end,
        location=location,
        semester=label,
        sem_start=first,
        sem_end=last,
        days_off=calendar.days_off(
            course_num, datetime.strptime(start, "%I:%M%p").time()
        ),
    )
    [event], [rule] = build_events_and_rrules(
        [soc], {(course_num, label): 1}, {"Lectures": {1: 1}}, agent_run_id=None
    )
    event.pop("_identity")
    rule.pop("_identity")
    exdates = [RecurrenceExdate(exdate=d) for d in rule.pop("_exdates")]
    now = datetime.combine(first, time(), tzinfo=timezone.utc)
    rows = _build_occurrence_rows(
        Event(id=1, **event), RecurrenceRule(**rule), exdates, [], [], [], now
    )
    start_time = datetime.strptime(start, "%I:%M%p").time()
    local = [
        row["start_datetime"].astimezone(event["start_datetime"].tzinfo) for row in rows
    ]
    assert {dt.time() for dt in local} == {start_time}
    return {dt.date() for dt in local}


def test_no_class_on_breaks_and_after_the_last_day():
    fall = occurrence_days("Fall_26")
    assert min(fall) == date(2026, 8, 24)
    assert max(fall) == date(2026, 12, 4)
    off = {date(2026, 9, 7), date(2026, 11, 25), date(2026, 11, 27)}
    off |= {date(2026, 10, d) for d in (12, 14, 16)}
    assert not fall & off

    spring = occurrence_days("Spring_27")
    assert min(spring) == date(2027, 1, 20)
    assert max(spring) == date(2027, 4, 30)
    assert not spring & {date(2027, 3, d) for d in (8, 10, 12)}
    assert date(2027, 4, 16) not in spring


def test_evening_classes_meet_on_democracy_day():
    election_day = date(2026, 11, 3)
    day = {"label": "Fall_26", "days": "TR"}
    assert election_day not in occurrence_days(**day)
    evening = {**day, "start": "06:30PM", "end": "09:20PM"}
    assert election_day in occurrence_days(**evening)


def test_minis_run_for_half_the_semester():
    early = occurrence_days(section="A3")
    late = occurrence_days(section="14")
    assert max(early) == date(2027, 3, 5)
    assert min(late) == date(2027, 3, 15)
    assert early | late == occurrence_days(section="Lec 1")


def test_heinz_holds_no_class_on_mini_exam_day():
    assert max(occurrence_days(section="A3", course_num="94819")) == date(2027, 3, 3)


def test_qatar_follows_its_own_calendar():
    fall = occurrence_days("Fall_26", DOHA, days="UTR")
    assert min(fall) == date(2026, 8, 23)
    assert max(fall) == date(2026, 12, 3)
    assert date(2026, 11, 26) in fall  # Thanksgiving is a Pittsburgh holiday
    assert date(2026, 10, 13) not in fall
    spring = occurrence_days("Spring_27", DOHA, days="UTR")
    assert min(spring) == date(2027, 1, 10)
    assert max(spring) == date(2027, 4, 22)
    assert date(2027, 2, 9) not in spring
