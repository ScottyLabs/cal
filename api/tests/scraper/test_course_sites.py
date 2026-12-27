from datetime import date

from app.models.models import AgentRun, CalendarSource, Course
from scraper import course_sites


def test_each_large_course_is_linked_once(db, org_factory):
    systems = org_factory(name="15-213 Systems", type="COURSE")
    theory = org_factory(name="15-410 Operating Systems", type="COURSE")
    for number, org in (("15213", systems), ("15410", theory)):
        db.add(Course(course_number=number, course_name=org.name, org_id=org.id))
    db.flush()
    run = AgentRun(agent_version="course-sites")
    for _ in range(2):
        course_sites.save(db, run, course_sites.read(date(2027, 1, 19)))
        db.flush()
    [link] = db.query(CalendarSource).all()
    assert (link.org_id, link.url) == (systems.id, "https://www.cs.cmu.edu/~213/")
    # Not yet read, so its turn is next. Nobody has checked it.
    assert (link.next_due_at, link.created_by_user_id) == (None, None)
    # The website of a course without office hours on it is still good to know.
    assert theory.website == "https://www.cs.cmu.edu/~410/"
