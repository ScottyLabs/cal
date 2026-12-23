import re

from scraper.monitors.academic.sasc_schedule import (
    TIME_RANGE,
    Schedule,
    Session,
    fetch,
    find_table,
    parse_course,
    parse_day,
    parse_time_range,
    text_lines,
)
from scraper.monitors.base_scraper import BaseScraper

PT_URL = "https://www.cmu.edu/student-success/programs/tutoring.html"


class PeerTutoringScraper(BaseScraper):
    """Drop-in tutoring. One-on-one tutoring is by appointment and has no schedule."""

    def __init__(self, db):
        super().__init__(db, "Peer Tutoring", "SASC")

    def scrape_data_only(self) -> Schedule:
        return parse_tutoring_page(fetch(PT_URL, self.headers))


def parse_tutoring_page(html) -> Schedule:
    table, semester, begins = find_table(html, "dropintable")
    # Some semesters: "All Drop-In Tutoring Sessions are from 8:00pm - 10:00pm (unless otherwise noted)"
    default_time = parse_time_range(table.caption.get_text(" "))
    sessions, unreadable = [], []

    courses = []
    for row in table("tr"):
        cells = [" ".join(text_lines(cell)) for cell in row("td")]
        if not cells:  # column labels
            continue
        # A course that meets on several days spans rows, and only the first has the <th>.
        if row.th:
            # One per line, or joined as "15-150 Functional Programming, & 15-151 ...".
            names = re.split(
                r"[\s,&]*\b(?=\d{2}-\d{3}\b)", " ".join(text_lines(row.th))
            )
            courses = [parse_course(name) for name in names if name]

        day = parse_day(cells[0])
        # The time has been in the day cell and in the location cell.
        time_range = parse_time_range(" ".join(cells[:2])) or default_time
        if len(cells) != 3 or not day or not time_range or not all(courses):
            unreadable.append(" ".join(row.get_text(" ").split()))
            continue

        location = re.sub(rf"\(?{TIME_RANGE}\)?", "", cells[1], flags=re.IGNORECASE)
        for course_num, course_name in courses:
            sessions.append(
                Session(
                    course_num=course_num,
                    description=f"{course_name} with {cells[2]}",
                    day=day,
                    start_time=time_range[0],
                    end_time=time_range[1],
                    location=location.strip(),
                )
            )

    return Schedule(semester, begins, sessions, unreadable)
