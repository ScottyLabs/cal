"""Against a small Stellic on this computer. Its answers have the shape that the parser of CMU Courses reads."""

import json
import pathlib
import threading
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm import Session

from app.models.models import Event
from app.models.schedule_sections import SOC_SOURCE_URL
from scraper.monitors.academic import class_rooms
from scraper.monitors.academic.class_rooms import room_of
from scraper.scripts import export_class_rooms

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
SECTIONS = json.loads((FIXTURES / "stellic_sections.json").read_text())
PROFILE = {
    "username": "someone",
    "default_plan_id": "plan-5",
    "term_joined": {"semester": 1, "year": 2024},
}
COOKIE = "sessionid=very-secret; csrftoken=token-1; other=x"
NEW_YORK = ZoneInfo("America/New_York")


class Stellic(HTTPServer):
    def __init__(self):
        super().__init__(("127.0.0.1", 0), Handler)
        self.asked = []
        # By course: the data of the answer, or a status.
        self.answers = {"15-122": SECTIONS}
        self.login = PROFILE


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.course = parse_qs(urlsplit(self.path).query)["course_code"][0]
        empty = {"success": False}
        self.answer(self.course, self.server.answers.get(self.course, empty))

    def do_POST(self):
        self.answer("login", self.server.login)

    def answer(self, name, answer):
        self.server.asked.append((name, self.path, dict(self.headers)))
        self.send_response(answer if isinstance(answer, int) else 200)
        self.send_header("Set-Cookie", "sessionid=another")
        if answer == 302:
            self.send_header("Location", "/login?course_code=login-page")
        elif answer == 429:
            self.send_header("Retry-After", "0")
        self.end_headers()
        if isinstance(answer, str):
            self.wfile.write(answer.encode())
        elif isinstance(answer, dict):
            self.wfile.write(f")]}}',\n{json.dumps(answer)}".encode())

    def log_message(self, *args):
        pass


@pytest.fixture
def stellic(monkeypatch):
    server = Stellic()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(
        class_rooms, "BASE_URL", f"http://127.0.0.1:{server.server_port}"
    )
    monkeypatch.setattr(class_rooms, "PAUSE", 0)
    yield server
    server.shutdown()
    server.server_close()


@pytest.fixture
def add_class(db, org_factory, event_factory, recurrence_rule_factory):
    def add(title, days, start, end, **kwargs):
        def at(time):
            return datetime.fromisoformat(f"2027-01-12T{time}").replace(tzinfo=NEW_YORK)

        event = event_factory(
            title=title,
            semester=kwargs.pop("semester", "Spring_27"),
            source_url=SOC_SOURCE_URL,
            location="Pittsburgh, Pennsylvania",
            start_datetime=at(start),
            end_datetime=at(end),
            **kwargs,
        )
        recurrence_rule_factory(event_id=event.id, by_day=days)
        return event

    return add


@pytest.fixture
def export(db, stellic, tmp_path, monkeypatch):
    """Runs the script, and answers with the sentence it stops with."""
    cookie = tmp_path / "stellic-cookie.txt"
    cookie.write_text(f"{COOKIE}\n")
    monkeypatch.setenv("STELLIC_COOKIE_FILE", str(cookie))

    def session(_engine):
        db.flush()
        return Session(bind=db.connection(), join_transaction_mode="create_savepoint")

    monkeypatch.setattr(export_class_rooms, "Session", session)

    def run(*args):
        stellic.asked.clear()
        stopped = export_class_rooms.main(["--semester", "Spring_27", *args])
        db.expire_all()
        return stopped

    run.cookie = cookie
    return run


def rooms(db):
    return {
        (event.title, event.start_datetime.astimezone(NEW_YORK).hour): event.room
        for event in db.query(Event).filter_by(semester="Spring_27")
    }


def asked(stellic):
    return [name for name, _, _ in stellic.asked]


def test_only_an_exact_match_gets_a_room(db, add_class, export, capsys):
    add_class("15122 Lec 1", ["TH", "TU"], "09:30", "10:50")
    add_class("15122 Lec 1", ["TU"], "19:00", "20:20")
    add_class("15122 A", ["FR"], "09:00", "09:50", room="Old 1")
    add_class("15122 AA", ["FR"], "09:00", "09:50")
    add_class("15122 Lec 1", ["TU"], "09:30", "10:50", semester="Fall_26")
    other_room_each_day = add_class("15122 B", ["MO", "WE"], "10:00", "10:50")
    undated = add_class("15122 C", ["FR"], "11:00", "11:50")
    without_times = add_class("15122 D", ["FR"], "12:00", "12:50")

    assert export() is None

    assert rooms(db) == {
        ("15122 Lec 1", 9): "GHC 4401",
        ("15122 Lec 1", 19): None,
        ("15122 A", 9): "WEH 5310",
        ("15122 AA", 9): None,
        ("15122 B", 10): None,
        ("15122 C", 11): None,
        ("15122 D", 12): None,
    }
    assert {other_room_each_day.room, undated.room, without_times.room} == {None}
    assert db.query(Event).filter_by(semester="Fall_26").one().room is None
    summary = capsys.readouterr().out
    assert "[ok] 2 rooms" in summary
    assert "3 without: Stellic has no section with this name" in summary
    assert "1 without: Stellic has several rooms" in summary
    assert "1 without: Stellic has no room yet" in summary


def test_the_only_lecture_is_the_first_section(db, add_class, export):
    add_class("15122 Lec", ["TU", "TH"], "09:30", "10:50")
    export()
    assert rooms(db) == {("15122 Lec", 9): "GHC 4401"}


def test_a_room_with_a_name_is_not_a_code():
    assert room_of({"building": "CUC", "room": "MCCNMY"}) == "McConomy Auditorium, CUC"
    assert room_of({"building": "CMU", "room": "REMOTE"}) == "Remote"
    assert room_of({"building": "PH", "room": "A18B"}) == "PH A18B"


@pytest.mark.parametrize(
    ("days", "start", "end"),
    [
        (["FR", "MO"], "09:00", "09:50"),
        (["TH"], "09:00", "09:50"),
        (["FR"], "09:00", "10:20"),
        (["FR"], "09:30", "09:50"),
    ],
)
def test_a_class_that_moved_loses_its_room(db, add_class, export, days, start, end):
    event = add_class("15122 A", days, start, end, room="WEH 5310")
    export()
    db.refresh(event)
    assert event.room is None


def test_what_a_person_edited_and_what_stellic_does_not_list_stay(
    db, add_class, export
):
    add_class("15122 A", ["FR"], "09:00", "09:50", user_edited=[1])
    add_class("21241 A", ["FR"], "14:00", "14:50", room="DH 2210")
    export()
    assert rooms(db) == {("15122 A", 9): None, ("21241 A", 14): "DH 2210"}


def test_requests_are_like_those_of_the_website(add_class, export, stellic):
    add_class("15122 A", ["FR"], "09:00", "09:50")
    add_class("15150 A", ["FR"], "09:00", "09:50")
    export()

    assert asked(stellic) == ["login", "15-122", "15-150"]
    for _, _, headers in stellic.asked:
        assert headers["Cookie"] == COOKIE
        assert headers["X-CSRFToken"] == "token-1"
        assert headers["X-Requested-With"] == "XMLHttpRequest"
    assert parse_qs(urlsplit(stellic.asked[1][1]).query) == {
        "campus_id": ["1"],
        "course_code": ["15-122"],
        "physical_year": ["2026"],
        "plan_id": ["plan-5"],
        "sem_id": ["2"],
        # Spring 2027 is in the third year of someone who came in Fall 2024.
        "year": ["3"],
    }


def test_the_first_check_is_one_course_and_writes_nothing(
    db, add_class, export, stellic, capsys
):
    add_class("15122 A", ["FR"], "09:00", "09:50")
    add_class("15150 A", ["FR"], "09:00", "09:50")

    assert export("--course", "15122", "--dry-run") is None

    assert asked(stellic) == ["login", "15-122"]
    assert set(rooms(db).values()) == {None}
    out = capsys.readouterr().out
    assert "   1, TU TH 09:30-10:50: GHC 4401" in out
    assert "   15122 A, FR 09:00-09:50: WEH 5310" in out


@pytest.mark.parametrize("refusal", [401, 403, 429, 302, "<html>Sign in</html>"])
def test_a_refusal_stops_the_run_which_can_go_on_later(
    db, add_class, export, stellic, refusal
):
    add_class("15122 A", ["FR"], "09:00", "09:50")
    add_class("15150 A", ["FR"], "09:00", "09:50")
    add_class("15210 A", ["FR"], "09:00", "09:50")
    stellic.answers["15-150"] = refusal

    stopped = export()

    assert asked(stellic) == ["login", "15-122", "15-150"]
    assert "1 of 3 courses are done, go on with --from 15-150" in stopped
    assert "secret" not in stopped and "plan-5" not in stopped
    assert rooms(db)["15122 A", 9] == "WEH 5310"

    del stellic.answers["15-150"]
    assert export("--from", "15-150") is None
    assert asked(stellic) == ["login", "15-150", "15-210"]


def test_an_answer_for_another_semester_stops_the_run(db, add_class, export, stellic):
    add_class("15122 A", ["FR"], "09:00", "09:50")
    fall = json.dumps(SECTIONS).replace("2027-01-12", "2026-08-24")
    stellic.answers["15-122"] = json.loads(fall)

    assert "another semester" in export()
    assert set(rooms(db).values()) == {None}


def test_without_a_session_no_course_is_asked_for(add_class, export, stellic):
    add_class("15122 A", ["FR"], "09:00", "09:50")

    stellic.login = "<html>Sign in</html>"
    assert "sign in and save a new cookie" in export()
    assert asked(stellic) == ["login"]

    for text in ("sessionid=very-secret", f"{COOKIE}\n{COOKIE}", ""):
        export.cookie.write_text(text)
        stopped = export()
        assert "whole Cookie header" in stopped and "secret" not in stopped
    export.cookie.unlink()
    assert "cannot be read" in export()
    assert asked(stellic) == []


@pytest.mark.parametrize("semester", ["Summer1_27", "Spring_2027"])
def test_only_fall_and_spring(export, semester):
    assert "must be like" in export("--semester", semester)
