"""Adding courses from a picture of a schedule."""

from types import SimpleNamespace

import pytest

from app.models.models import Course
from app.services import ai, class_schedule

from ..conftest import ALICE
from .conftest import DOHA

JPEG = b"\xff\xd8\xff\xe0 a picture"


@pytest.fixture
def scan(client, bearer, monkeypatch):
    def scan(schedule_id, *courses, semester="Spring 2027"):
        found = [{"number": number, "sections": labels} for number, labels in courses]
        monkeypatch.setattr(
            ai, "ask", lambda *_: {"semester": semester, "courses": found}
        )
        return client.post(
            f"/api/schedules/{schedule_id}/scan", data=JPEG, headers=bearer(**ALICE)
        )

    return scan


@pytest.fixture
def course(db, add_course, occurrences):
    """15-122, with a row of its own as the scraper makes it."""
    org = add_course("Lec 1", "Lec 2", "A", "B", ("Lec 3", DOHA), ("W", DOHA))
    db.add(Course(course_number="15122", course_name="Principles", org_id=org.id))
    db.commit()
    occurrences()
    return org


@pytest.mark.parametrize(
    ("labels", "chosen", "needs"),
    [
        (["Lec 2", "B"], ["Lec 2", "B"], None),
        (["Lecture 2", "Section b"], ["Lec 2", "B"], None),
        (["2", "B"], ["Lec 2", "B"], None),
        (["2 (Lec)", "Rec B"], ["Lec 2", "B"], None),
        # Nobody is in two sections.
        (["Lec 2", "A", "B"], ["Lec 2"], "section"),
        (["B"], ["B"], "lecture"),
        # What nobody offers is left to choose.
        (["Z"], [], "section"),
        ([], [], "section"),
    ],
)
def test_a_course_with_its_sections(
    course, schedule, scan, load, labels, chosen, needs
):
    schedule_id = schedule()
    resp = scan(schedule_id, ("15-122", labels))
    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == {"added": ["15-122"], "missing": []}
    [term] = load(schedule_id)["terms"]
    assert (term["chosen"], term["needs"]) == (chosen, needs)


def test_courses_that_are_not_offered_are_named(course, schedule, scan):
    resp = scan(schedule(), ("15122", ["A"]), ("99-999", ["A"]), ("hello", []))
    assert resp.get_json() == {"added": ["15-122"], "missing": ["99-999"]}


def test_pictures_that_do_not_help(course, schedule, scan):
    schedule_id = schedule()
    assert scan(schedule_id).status_code == 422
    resp = scan(schedule_id, ("15-122", ["A"]), semester="Fall 2026")
    assert resp.status_code == 409
    assert (
        resp.get_json()["error"]
        == "This is your Fall 2026 schedule. Upload the one for Spring 2027."
    )


SIO = """Jane Doe
Planned Schedule for Semester
11111 A
Official Schedule for Spring 2027
TITLE / NUMBER & SECTION DATES / TIMES UNITS STATUS
PRINCIPLES
15122 2
T Th
09:30AM to 10:50AM
0.0 Registered
PRINCIPLES
15122 B
F
12.0 Registered
SOMETHING ELSE
99999 A
TOTAL UNITS: 12.0 MAX UNITS: 54.0
Waitlist for Spring 2027
OTHER
15213 A"""


def test_the_pdf_that_sio_prints_needs_no_ai(
    course, schedule, client, bearer, load, monkeypatch
):
    class Page:
        def __init__(self, text):
            self.text = text

        def extract_text(self):
            return self.text

    monkeypatch.setattr(ai, "ask", None)

    def send(text):
        reader = SimpleNamespace(pages=[Page(text)])
        monkeypatch.setattr(class_schedule, "PdfReader", lambda _: reader)
        return client.post(
            f"/api/schedules/{schedule_id}/scan",
            data=b"%PDF-1.3",
            content_type="application/pdf",
            headers=bearer(**ALICE),
        )

    schedule_id = schedule()
    assert send(SIO).get_json() == {"added": ["15-122"], "missing": ["99-999"]}
    assert load(schedule_id)["terms"][0]["chosen"] == ["Lec 2", "B"]
    assert send(SIO.replace("Spring 2027", "Fall 2026")).status_code == 409
    assert send("A recipe").status_code == 422


def test_a_broken_pdf_is_not_a_schedule():
    assert class_schedule.read_pdf(b"%PDF-1.3 nothing") == ("", {})


def test_the_schedule_of_someone_else(course, schedule, scan):
    assert scan(schedule() + 1000, ("15-122", ["A"])).status_code == 404
