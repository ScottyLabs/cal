import datetime
import json
import re
import time
from pathlib import Path
from typing import NamedTuple

import requests
from requests.adapters import HTTPAdapter
from urllib3.util import Retry

from scraper.helpers.recurrence import parse_soc_time
from scraper.monitors.base_scraper import BaseScraper

BASE_URL = "https://academicaudit.andrew.cmu.edu"
# Seconds before every request.
PAUSE = 2
# Stellic's numbers for the terms.
FALL, SPRING, SUMMER = 1, 2, 3
# Before the JSON of every answer, so that other sites cannot run it as a script.
PREFIX = ")]}'"
NO_ROOM = {"", "TBA", "TBD", "DNM"}
# What Stellic has a code for and nobody else.
NAMED_ROOMS = {
    "CFA ACH": "Alumni Concert Hall, CFA",
    "CFA KRESGE": "Kresge Theatre, CFA",
    "CMU REMOTE": "Remote",
    "CUC FITNES": "Fitness Center, CUC",
    "CUC MCCNMY": "McConomy Auditorium, CUC",
    "CUC POOL": "Swimming Pool, CUC",
    "CUC W GYM": "Wiegand Gym, CUC",
    "OFF CAMPUS": "Off campus",
    "OFF PITT": "Off campus",
}


class StellicError(RuntimeError):
    """Why no more requests should be made. Its text never has the session or an answer in it."""


class Meeting(NamedTuple):
    # "A", or "1" for the first lecture.
    section: str
    # As in a recurrence rule: {"TU", "TH"}.
    days: frozenset[str]
    start: datetime.time
    end: datetime.time
    room: str | None


class ClassRoomsScraper(BaseScraper):
    """Reads the rooms from Stellic as CMU Courses does, with the session of the person who runs it. Of an answer only the meetings are kept, because the rest can be about that person."""

    def __init__(self, db, semester_label: str, cookie_file: str | None):
        super().__init__(db, "Class Rooms", "Stellic")
        # Stellic has one summer term, the Schedule of Classes two.
        match = re.fullmatch(r"(Fall|Spring)_(\d\d)", semester_label)
        if not match:
            raise StellicError("The semester must be like Fall_26 or Spring_27")
        self.term = FALL if match[1] == "Fall" else SPRING
        self.year = 2000 + int(match[2])

        cookie, csrf = read_cookie(cookie_file)
        self.session = requests.Session()
        # For when the server is away for a moment. A refusal is not asked again.
        self.session.mount(
            BASE_URL,
            HTTPAdapter(
                max_retries=Retry(
                    total=3,
                    backoff_factor=PAUSE,
                    status_forcelist=(502, 503, 504),
                    respect_retry_after_header=False,
                    raise_on_status=False,
                )
            ),
        )
        self.session.headers.update(
            {
                "Cookie": cookie,
                "X-CSRFToken": csrf,
                "X-Requested-With": "XMLHttpRequest",
                "Referer": f"{BASE_URL}/app/courses",
            }
        )

    def log_in(self) -> None:
        """Checks the session, and takes from the profile what Stellic needs to find a term: it counts years from the one in which the person joined."""
        profile = self._ask(
            "POST",
            "/planner/getstudentprofile/",
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Origin": BASE_URL,
                "Referer": f"{BASE_URL}/app/home",
            },
        )
        joined = profile["term_joined"]
        self.academic_year = academic_year(self.year, self.term)
        self.plan_year = (
            self.academic_year - academic_year(joined["year"], joined["semester"]) + 1
        )
        self.plan_id = profile["default_plan_id"]

    def scrape_course(self, course: str) -> list[Meeting]:
        """The weekly meetings of a course like "15-122". Empty when Stellic lists none."""
        answer = self._ask(
            "GET",
            "/planner/getcoursesections/",
            params={
                "campus_id": 1,
                "course_code": course,
                "physical_year": self.academic_year,
                "plan_id": self.plan_id,
                "sem_id": self.term,
                "year": self.plan_year,
            },
        )
        return parse_sections(answer, course, self.year, self.term)

    def _ask(self, method: str, path: str, **kwargs) -> dict:
        time.sleep(PAUSE)
        try:
            response = self.session.request(
                method, BASE_URL + path, timeout=90, allow_redirects=False, **kwargs
            )
        except requests.RequestException as error:
            # Its text has the address, and in it the plan of the person.
            raise StellicError(
                f"Stellic could not be reached ({type(error).__name__})."
            ) from None
        status = response.status_code
        if status == 429:
            raise StellicError("Stellic says there were too many requests (429).")
        response.encoding = "utf-8"
        # Without a session the answer is the way to the login, or a page.
        if status in (401, 403) or (
            status < 400 and not response.text.startswith(PREFIX)
        ):
            raise StellicError(
                f"Stellic does not accept the session ({status}), sign in and save a new cookie."
            )
        if status >= 400:
            raise StellicError(f"Stellic failed ({status}).")
        return json.loads(response.text.partition("\n")[2])


def read_cookie(path: str | None) -> tuple[str, str]:
    """The Cookie header in the file, and the CSRF token in it."""
    if not path:
        raise StellicError(
            "No Stellic session: set STELLIC_COOKIE_FILE to the file with your cookie."
        )
    try:
        cookie = Path(path).read_text().strip()
    except OSError as error:
        raise StellicError(
            f"The cookie file {path} cannot be read ({error.strerror})."
        ) from None
    csrf = re.search(r"(?:^|;\s*)csrftoken=([^;\s]+)", cookie)
    if not csrf or not (cookie.isascii() and cookie.isprintable()):
        raise StellicError(
            f"{path} does not have the whole Cookie header of a request to Stellic on one line."
        )
    return cookie, csrf[1]


def academic_year(year: int, term: int) -> int:
    """The year in which it began: 2026 for Spring 2027."""
    return year if term == FALL else year - 1


def term_of(date: str) -> tuple[int, int]:
    """(2027, SPRING) for a section that starts on "2027-01-12"."""
    year, month = (int(part) for part in date.split("-")[:2])
    return year, SPRING if month < 5 else SUMMER if month < 8 else FALL


def parse_sections(answer: dict, course: str, year: int, term: int) -> list[Meeting]:
    meetings = []
    # What Stellic does not know can be null, "" or [].
    for entry in answer.get("data_list") or []:
        if entry["course"]["code"] != course:
            continue
        for group in entry.get("section_groups") or []:
            for section in group.get("sections") or []:
                date = section.get("start_date")
                if not date:
                    continue
                if term_of(date) != (year, term):
                    # Stellic can answer for another term of the plan than the one asked for.
                    raise StellicError(
                        f"Stellic answered with sections of {course} that start on {date}, which is another semester."
                    )
                for timing in section.get("timings") or []:
                    hours = timing.get("time") or {}
                    if not (hours.get("start") and hours.get("end")):
                        continue
                    meetings.append(
                        Meeting(
                            section["name"].strip(),
                            frozenset(day[:2].upper() for day in timing["days"]),
                            parse_soc_time(hours["start"].replace(" ", "").upper()),
                            parse_soc_time(hours["end"].replace(" ", "").upper()),
                            room_of(timing),
                        )
                    )
    return meetings


def room_of(timing: dict) -> str | None:
    """ "DH 2210", or None while a part of it is not set."""
    parts = [(timing.get(name) or "").strip() for name in ("building", "room")]
    if any(part.upper() in NO_ROOM for part in parts):
        return None
    room = " ".join(parts)
    return NAMED_ROOMS.get(room, room)
