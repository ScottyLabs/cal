"""The Schedule of Classes is imported again and again, after the rooms were added."""

from datetime import date

import pytest

from scraper.models import ScheduleOfClasses
from scraper.persistence.supabase_events import sync_semester_events
from scraper.persistence.supabase_recurrence import replace_recurrence_rules
from scraper.transforms.soc_events import SOC_SOURCE_URL, build_events_and_rrules
from tests.scraper_monitors.test_export_sasc import FakeSupabase


@pytest.fixture
def import_section():
    """Imports section A of 15-122 as the only class, and returns the stored events."""
    db = FakeSupabase()

    def run(days="TR", start="09:30AM", first_day=date(2027, 1, 12)):
        section = ScheduleOfClasses(
            id=None,
            course_num="15122",
            course_name="Principles",
            lecture_section="A",
            lecture_days=days,
            lecture_time_start=start,
            lecture_time_end="10:50AM",
            location="Pittsburgh, Pennsylvania",
            semester="Spring_27",
            sem_start=first_day,
            sem_end=date(2027, 4, 30),
        )
        events, rules = build_events_and_rrules(
            [section], {("15122", "Spring_27"): 1}, {"Lectures": {1: 1}}, 1
        )
        ids = sync_semester_events(db, events, "Spring_27", SOC_SOURCE_URL)
        replace_recurrence_rules(db, rules, ids)
        return db.rows["events"]

    return run


@pytest.mark.parametrize("now", [{}, {"first_day": date(2027, 1, 19)}])
def test_a_class_keeps_its_room(import_section, now):
    import_section()[0]["room"] = "GHC 4401"
    assert [event["room"] for event in import_section(**now)] == ["GHC 4401"]


@pytest.mark.parametrize("now", [{"days": "MW"}, {"start": "10:00AM"}])
def test_a_class_that_moved_does_not_keep_the_old_room(import_section, now):
    import_section()[0]["room"] = "GHC 4401"
    assert [event["room"] for event in import_section(**now)] == [None]
