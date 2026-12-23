from datetime import date

from scraper.helpers.semester import PITTSBURGH
from scraper.models import ScheduleOfClasses
from scraper.transforms.soc_events import build_events_and_rrules, orgs_by_category

DOHA = "Doha, Qatar"


def categories(*sections):
    """{(section, campus): category} for one course with these sections."""
    rows = [
        ScheduleOfClasses(
            id=None,
            course_num="21120",
            course_name="Differential and Integral Calculus",
            lecture_section=section,
            lecture_days="MWF",
            lecture_time_start="10:00AM",
            lecture_time_end="10:50AM",
            location=campus,
            semester="Spring_27",
            sem_start=date(2027, 1, 19),
            sem_end=date(2027, 4, 30),
        )
        for section, campus in sections
    ]
    org_ids = {("21120", "Spring_27"): 1}
    names = {
        name: dict.fromkeys(orgs, name)
        for name, orgs in orgs_by_category(rows, org_ids).items()
    }
    events, _ = build_events_and_rrules(rows, org_ids, names, agent_run_id=None)
    return {
        (e["title"].removeprefix("21120 "), e["location"]): e["category_id"]
        for e in events
    }


def test_letters_next_to_a_lec_are_recitations():
    assert categories(("Lec 1", PITTSBURGH), ("A", PITTSBURGH)) == {
        ("Lec 1", PITTSBURGH): "Lectures",
        ("A", PITTSBURGH): "Recitations",
    }


def test_letters_and_minis_without_a_lec_are_the_class():
    sections = [("A", PITTSBURGH), ("B", PITTSBURGH), ("A3", PITTSBURGH)]
    assert set(categories(*sections).values()) == {"Lectures"}


def test_section_on_a_campus_without_the_lec_is_the_class():
    result = categories(("Lec", PITTSBURGH), ("A", PITTSBURGH), ("W", DOHA))
    assert result[("A", PITTSBURGH)] == "Recitations"
    assert result[("W", DOHA)] == "Lectures"
