import re
from dataclasses import dataclass
from datetime import date, time, timedelta

# Classes from 5 pm on still meet on Democracy Day.
EVENING = time(17)
# Heinz College (90 to 95) gives its mini exams on the last Friday of the main campus mini and holds no classes that day.
HEINZ_PREFIXES = ("90", "91", "92", "93", "94", "95")


def _days(first: date, last: date) -> frozenset[date]:
    return frozenset(first + timedelta(n) for n in range((last - first).days + 1))


@dataclass(frozen=True)
class AcademicCalendar:
    """One campus's class days in one semester; first and last days are inclusive."""

    first_day: date
    last_day: date
    # Last day of mini 1 or 3, first day of mini 2 or 4.
    early_mini_end: date
    late_mini_start: date
    no_class: frozenset[date]
    no_daytime_class: frozenset[date] = frozenset()
    heinz_no_class: frozenset[date] = frozenset()

    def section_dates(self, section: str) -> tuple[date, date]:
        """First and last class day of a section. A label ending in a digit is a
        mini (A1, B2, 13): the digit is the mini number, 1 and 3 being the first
        half of the semester. "Lec 1" is a full-semester lecture."""
        if re.fullmatch(r"(?!LEC)\w+[1-6]", section.upper()):
            if int(section[-1]) % 2:
                return self.first_day, self.early_mini_end
            return self.late_mini_start, self.last_day
        return self.first_day, self.last_day

    def days_off(self, course_num: str, start_time: time) -> frozenset[date]:
        days = self.no_class
        if start_time < EVENING:
            days |= self.no_daytime_class
        if course_num.startswith(HEINZ_PREFIXES):
            days |= self.heinz_no_class
        return days


# Every campus not listed follows Pittsburgh. A break runs through the weekend before classes resume. Sources, linked from https://www.cmu.edu/hub/calendar/:
# - Pittsburgh: https://www.cmu.edu/hub/calendar/docs/2627-academic-calendar.pdf and 2728-academic-calendar.pdf
# - Heinz: https://www.heinz.cmu.edu/heinz-shared/_files/img/current-students/heinz-college-academic-calendar-summary-2026-2027.pdf
# - Qatar: https://www.qatar.cmu.edu/wp-content/uploads/2026/08/CMUQ-2026-2027-Academic-Calendar_19Aug2026.pdf
# - Rwanda: https://www.africa.engineering.cmu.edu/_files/documents/academics/academic-calendar-list-view.pdf
PITTSBURGH = "Pittsburgh, Pennsylvania"
CALENDARS = {
    "Fall_26": {
        PITTSBURGH: AcademicCalendar(
            first_day=date(2026, 8, 24),
            last_day=date(2026, 12, 4),
            early_mini_end=date(2026, 10, 9),
            late_mini_start=date(2026, 10, 19),
            no_class=frozenset({date(2026, 9, 7)})  # Labor Day
            | _days(date(2026, 10, 12), date(2026, 10, 18))  # Fall Break
            | _days(date(2026, 11, 25), date(2026, 11, 29)),  # Thanksgiving
            no_daytime_class=frozenset({date(2026, 11, 3)}),  # Democracy Day
            heinz_no_class=frozenset({date(2026, 10, 9)}),
        ),
        "Doha, Qatar": AcademicCalendar(
            first_day=date(2026, 8, 23),
            last_day=date(2026, 12, 3),
            early_mini_end=date(2026, 10, 8),
            late_mini_start=date(2026, 10, 18),
            no_class=_days(date(2026, 9, 13), date(2026, 9, 14))
            | _days(date(2026, 10, 11), date(2026, 10, 17))  # Fall Break
            # Break, then Day for Community Engagement
            | _days(date(2026, 11, 11), date(2026, 11, 14)),
        ),
        "Kigali, Rwanda": AcademicCalendar(
            first_day=date(2026, 8, 24),
            last_day=date(2026, 12, 4),
            early_mini_end=date(2026, 10, 9),
            late_mini_start=date(2026, 10, 19),
            no_class=_days(date(2026, 10, 12), date(2026, 10, 18))  # Fall Break
            | _days(date(2026, 11, 25), date(2026, 11, 29)),  # Thanksgiving
        ),
    },
    "Spring_27": {
        PITTSBURGH: AcademicCalendar(
            first_day=date(2027, 1, 19),
            last_day=date(2027, 4, 30),
            early_mini_end=date(2027, 3, 5),
            late_mini_start=date(2027, 3, 15),
            no_class=_days(date(2027, 3, 8), date(2027, 3, 14))  # Spring Break
            | _days(date(2027, 4, 15), date(2027, 4, 18)),  # Spring Carnival
            heinz_no_class=frozenset({date(2027, 3, 5)}),
        ),
        "Doha, Qatar": AcademicCalendar(
            first_day=date(2027, 1, 10),
            last_day=date(2027, 4, 22),
            early_mini_end=date(2027, 2, 25),
            late_mini_start=date(2027, 2, 28),
            # National Sports Day, then a break
            no_class=_days(date(2027, 2, 9), date(2027, 2, 13))
            | _days(date(2027, 3, 7), date(2027, 3, 13))  # Eid al-Fitr
            | _days(date(2027, 4, 4), date(2027, 4, 5)),
        ),
        "Kigali, Rwanda": AcademicCalendar(
            first_day=date(2027, 1, 18),
            last_day=date(2027, 4, 30),
            early_mini_end=date(2027, 3, 5),
            late_mini_start=date(2027, 3, 8),
            no_class=frozenset(
                {
                    date(2027, 2, 1),  # National Heroes' Day
                    date(2027, 3, 10),  # Eid al-Fitr (to be confirmed)
                    date(2027, 3, 12),  # Career fair
                    date(2027, 3, 26),  # Good Friday
                    date(2027, 3, 29),  # Easter Monday
                }
            )
            | _days(date(2027, 4, 7), date(2027, 4, 13)),  # Genocide memorial week
        ),
    },
    # Heinz, Qatar and Rwanda have not published these yet (December 2026).
    "Fall_27": {
        PITTSBURGH: AcademicCalendar(
            first_day=date(2027, 8, 23),
            last_day=date(2027, 12, 3),
            early_mini_end=date(2027, 10, 8),
            late_mini_start=date(2027, 10, 18),
            no_class=frozenset({date(2027, 9, 6)})  # Labor Day
            | _days(date(2027, 10, 11), date(2027, 10, 17))  # Fall Break
            | _days(date(2027, 11, 24), date(2027, 11, 28)),  # Thanksgiving
            no_daytime_class=frozenset({date(2027, 11, 2)}),  # Democracy Day
        ),
    },
    "Spring_28": {
        PITTSBURGH: AcademicCalendar(
            first_day=date(2028, 1, 18),
            last_day=date(2028, 4, 28),
            early_mini_end=date(2028, 3, 3),
            late_mini_start=date(2028, 3, 13),
            no_class=_days(date(2028, 3, 6), date(2028, 3, 12))  # Spring Break
            | _days(date(2028, 4, 6), date(2028, 4, 9)),  # Spring Carnival
        ),
    },
}
# The campuses with days of their own.
CAMPUSES = {PITTSBURGH, "Doha, Qatar", "Kigali, Rwanda"}


def get_academic_calendar(
    semester_label: str, location: str = PITTSBURGH
) -> AcademicCalendar:
    campuses = CALENDARS.get(semester_label)
    if campuses is None:
        raise ValueError(
            f"No academic calendar for {semester_label}: add its dates to "
            "CALENDARS from https://www.cmu.edu/hub/calendar/"
        )
    return campuses.get(location, campuses[PITTSBURGH])


def upcoming_term(today: date) -> str:
    """The term to plan for, like "Spring 2027": the one in session, or the next between terms."""
    try:
        return terms_ahead(today)[0].replace("_", " 20")
    except RuntimeError:
        return f"{'Spring' if today.month < 5 else 'Fall'} {today.year}"


def terms_ahead(today: date) -> list[str]:
    """The labels of the semesters in CALENDARS that are not over."""
    terms = [
        label
        for label, campuses in CALENDARS.items()
        if today <= campuses[PITTSBURGH].last_day
    ]
    if not terms:
        raise RuntimeError("CALENDARS ends here: add the dates of the next semesters")
    return terms


def what_is_missing(today: date) -> list[str]:
    """What someone has to add to CALENDARS, two months before it is needed."""
    soon = today + timedelta(days=60)
    missing = []
    if all(campuses[PITTSBURGH].last_day < soon for campuses in CALENDARS.values()):
        missing.append("the next semesters")
    for label, campuses in CALENDARS.items():
        first, last = campuses[PITTSBURGH].first_day, campuses[PITTSBURGH].last_day
        if today <= last and first <= soon:
            missing += [
                f"{label} in {campus}" for campus in sorted(CAMPUSES - campuses.keys())
            ]
    return missing


def has_begun(semester_label: str, today: date) -> bool:
    return get_academic_calendar(semester_label).first_day <= today
