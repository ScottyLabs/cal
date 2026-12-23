import re

from scraper.monitors.academic.sasc_schedule import (
    DAY,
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

SI_URL = "https://www.cmu.edu/student-success/programs/supp-inst.html"

# "Thursdays @ 6:00pm-7:00pm - POS 282", or with a comma or nothing instead of the @.
_SESSION = re.compile(
    rf"{DAY}\s*[@,]?\s*{TIME_RANGE}\s*-\s*(?P<location>.+)", re.IGNORECASE
)
# "Wednesday 3/26/2025 @ 5:00pm-7:30pm on Zoom"
_ONE_OFF = re.compile(rf"{DAY},? \d{{1,2}}/\d{{1,2}}", re.IGNORECASE)


class SupplementalInstructionScraper(BaseScraper):
    def __init__(self, db):
        super().__init__(db, "Supplemental Instruction", "SASC")

    def scrape_data_only(self) -> Schedule:
        return parse_si_page(fetch(SI_URL, self.headers))


def parse_si_page(html) -> Schedule:
    table, semester, begins = find_table(html, "si-table")
    sessions, unreadable = [], []

    for row in table("tr"):
        cells = row(["th", "td"])
        if not row.find("td"):  # column labels
            continue
        texts = [text_lines(cell) for cell in cells]
        course = parse_course(" ".join(texts[0]))
        if len(cells) != 4 or not course:
            unreadable.append(" | ".join(" ".join(t) for t in texts))
            continue

        course_num, course_name = course
        professors, leaders, times = " ".join(texts[1]), " ".join(texts[2]), texts[3]
        for line in times:
            # "Dates, times & locations ... will be announced in class."
            if _ONE_OFF.match(line) or not re.search(r"\d", line):
                print(f"   skipped, not a weekly session: {course_num} {line}")
                continue
            m = _SESSION.fullmatch(line)
            time_range = parse_time_range(line)
            if not m or not time_range or parse_time_range(m["location"]):
                unreadable.append(f"{course_num} {line}")
                continue
            sessions.append(
                Session(
                    course_num=course_num,
                    description=f"{course_name} ({professors}) with {leaders}",
                    day=parse_day(line),
                    start_time=time_range[0],
                    end_time=time_range[1],
                    location=m["location"],
                )
            )

    return Schedule(semester, begins, sessions, unreadable)
