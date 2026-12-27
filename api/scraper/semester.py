import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, time, timedelta
from time import monotonic
from typing import Any

from sqlalchemy import select

from app.models.models import ClassDays
from app.services.db import get_session

# Classes from 5 pm on still meet on Democracy Day.
EVENING = time(17)
# Heinz College (90 to 95) gives its mini exams on the last Friday of the main campus mini and holds no classes that day.
HEINZ_PREFIXES = ("90", "91", "92", "93", "94", "95")


def days_between(first: date, last: date) -> frozenset[date]:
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


PITTSBURGH = "Pittsburgh, Pennsylvania"
DOHA = "Doha, Qatar"
KIGALI = "Kigali, Rwanda"
# For what class_days.py refuses, like {"Fall_28": {KIGALI: AcademicCalendar(...)}}. It comes before what was read.
TYPED_IN: dict[str, dict[str, AcademicCalendar]] = {}

# Seconds until another process looks again.
_KEEP = 3600
_kept: tuple[float, dict[str, dict[str, AcademicCalendar]]] | None = None


def calendars() -> dict[str, dict[str, AcademicCalendar]]:
    """{"Fall_26": {campus: its calendar}}, in order. A campus without one follows Pittsburgh."""
    global _kept
    if not _kept or _kept[0] < monotonic():
        _kept = monotonic() + _KEEP, _load()
    return _kept[1]


def forget() -> None:
    global _kept
    _kept = None


def _load() -> dict[str, dict[str, AcademicCalendar]]:
    found = defaultdict(dict)
    with get_session() as db:
        for row in db.execute(select(ClassDays.__table__)).mappings():
            values: dict[str, Any] = {
                k: frozenset(v) if isinstance(v, list) else v for k, v in row.items()
            }
            label, campus = values.pop("semester"), values.pop("campus")
            found[label][campus] = AcademicCalendar(**values)
    for label, campuses in TYPED_IN.items():
        found[label] |= campuses
    return {
        label: found[label]
        for label in sorted(found, key=in_order)
        if PITTSBURGH in found[label]
    }


def in_order(label: str) -> tuple[str, bool]:
    """ "Fall_26" is before "Spring_27"."""
    return label[-2:], label.startswith("Fall")


def label_of(day: date) -> str:
    return f"{'Fall' if day.month > 6 else 'Spring'}_{day:%y}"


def get_academic_calendar(
    semester_label: str, location: str = PITTSBURGH
) -> AcademicCalendar:
    campuses = calendars().get(semester_label)
    if campuses is None:
        raise ValueError(f"No academic calendar for {semester_label}")
    return campuses.get(location, campuses[PITTSBURGH])


def upcoming_term(today: date) -> str:
    """The term to plan for, like "Spring 2027": the one in session, or the next between terms."""
    try:
        return terms_ahead(today)[0].replace("_", " 20")
    except RuntimeError:
        return f"{'Spring' if today.month < 5 else 'Fall'} {today.year}"


def terms_ahead(today: date) -> list[str]:
    """The labels of the semesters that are not over."""
    terms = [
        label
        for label, campuses in calendars().items()
        if today <= campuses[PITTSBURGH].last_day
    ]
    if not terms:
        raise RuntimeError("The dates of the next semesters are not known")
    return terms


def what_is_missing(today: date) -> list[str]:
    """What we should have by now. Pittsburgh posts its dates before the classes of a semester, the others in the June before the year."""
    needed = [(label_of(today + timedelta(days=180)), PITTSBURGH)]
    needed += [(label_of(today + timedelta(days=14)), name) for name in (DOHA, KIGALI)]
    known = calendars()
    return [
        f"{label} in {campus}"
        for label, campus in needed
        if campus not in known.get(label, {})
    ]


def has_begun(semester_label: str, today: date) -> bool:
    return get_academic_calendar(semester_label).first_day <= today
