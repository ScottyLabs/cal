"""The class sections of a course, and which of them a schedule shows.

The Schedule of Classes lists lectures ("Lec 1") and lettered or numbered
sections ("A", "B3") but not which lecture a section belongs to. A section is
therefore one pick, and the lecture a second one only where its campus has
several.
"""

import re
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import joinedload

from app.models.dates import class_times
from app.models.models import Course, Event, RecurrenceRule, Schedule

# An exam is an event of its course like a class, but not a section to choose. "15122 Final exam" is for everyone in the course on its campus, and "15122 Final exam Lec 1, Lec 2" for these sections.
EXAM = "Final exam"

# What the Schedule of Classes has of a section.
MEETINGS = ("class", "evening")
# And its final exam.
ALL_KINDS = (*MEETINGS, "exam")

DAYS = ("SU", "MO", "TU", "WE", "TH", "FR", "SA")


@dataclass
class Section:
    name: str
    # None when its time is not known yet. It then runs as long as `like`, another one on its campus.
    events: list[Event] = field(default_factory=list)
    like: "Section | None" = None
    # When a lecture is also listed, but probably only meets for its exams. Nobody has these in their week by themselves.
    evenings: list[Event] = field(default_factory=list)

    @property
    def _dated(self) -> list[Event]:
        return self.like.events if self.like else self.events

    @property
    def is_lecture(self) -> bool:
        return self.name.startswith("Lec")

    @property
    def location(self) -> str:
        return self._dated[0].location

    @property
    def ends_at(self) -> datetime:
        return max(
            end
            for event in self._dated
            for end in (
                event.end_datetime,
                *(rule.until for rule in event.recurrence_rules if rule.until),
            )
        )

    def to_dict(self, with_rooms: bool) -> dict:
        tz = ZoneInfo(self._dated[0].event_timezone)
        starts_at = min(event.start_datetime for event in self._dated)
        return {
            "name": self.name,
            "is_lecture": self.is_lecture,
            "location": self.location,
            "event_timezone": tz.key,
            "first_day": starts_at.astimezone(tz).date().isoformat(),
            "last_day": self.ends_at.astimezone(tz).date().isoformat(),
            "meetings": [_meeting(event, with_rooms) for event in self.events],
            **(
                {
                    "evenings": [
                        {**_meeting(event, with_rooms), "next": _next_date(event)}
                        for event in self.evenings
                    ]
                }
                if self.evenings
                else {}
            ),
        }


def _meeting(event: Event, with_room: bool) -> dict:
    days = {day for rule in event.recurrence_rules for day in rule.by_day or []}
    return {
        "days": sorted(days, key=DAYS.index),
        "start_datetime": event.start_datetime.isoformat(),
        "end_datetime": event.end_datetime.isoformat(),
        "room": event.room if with_room else None,
    }


def _next_date(event: Event) -> dict | None:
    """To open it."""
    for start, _ in class_times(event, first=datetime.now(timezone.utc)):
        day = start.astimezone(ZoneInfo(event.event_timezone)).date()
        return {"event_id": event.id, "day": day.isoformat()}
    return None


# {org id: its events, soonest first}
Events = dict[int, list[Event]]
# {semester: its sections}
Terms = dict[str, list[Section]]


def class_events(db, org_ids, kinds=MEETINGS) -> list[Event]:
    """Every class meeting of these courses, in every section. With ALL_KINDS also their final exams, see split_exams."""
    return (
        db.query(Event)
        .filter(Event.org_id.in_(org_ids), Event.kind.in_(kinds))
        .options(joinedload(Event.recurrence_rules))
        .order_by(Event.start_datetime, Event.id)
        .all()
    )


def for_other_calendars(
    event: Event, shown, with_meeting: bool = True
) -> tuple[str, str | None, str | None]:
    """The title, place and description where nothing else says that it is a class. `shown` has them: the event, or one date of it."""
    place = event.room or shown.location
    if not event.is_class:
        about = "\n\n".join(
            filter(
                None, (shown.description, event.meeting_url if with_meeting else None)
            )
        )
        return shown.title, place, about or None
    # "Pittsburgh, Pennsylvania" is only the campus. A room has a number.
    if not event.room and not re.search(r"\d", place):
        place = None
    # "Principles of Imperative Computation :: 15122 Lec 2"
    name = (shown.description or "").partition(" :: ")[0]
    title = f"{shown.title[:2]}-{shown.title[2:5]} {section_of(shown.title)}"
    return title, place, name or None


def section_of(title: str) -> str:
    """ "15122 Lec 1" is "Lec 1". Every final exam is only "Final exam"."""
    name = title.split(" ", 1)[-1]
    return EXAM if name.startswith(EXAM) else name


def exam_sections(title: str) -> list[str]:
    """ "15122 Final exam Lec 1, Lec 2" is for "Lec 1" and "Lec 2", and "15122 Final exam" for everyone."""
    names = title.partition(EXAM)[2].strip()
    return names.split(", ") if names else []


def split_exams(events: Iterable[Event]) -> tuple[Events, Events]:
    """The classes and the final exams, by org id."""
    classes, exams = defaultdict(list), defaultdict(list)
    for event in events:
        is_exam = event.kind == "exam"
        (exams if is_exam else classes)[event.org_id].append(event)
    return classes, exams


def untimed_sections(db, org_ids) -> dict[int, dict]:
    """{org id: the sections of a course whose time is not known yet}"""
    rows = db.query(Course.org_id, Course.untimed).filter(
        Course.org_id.in_(org_ids), Course.untimed.isnot(None)
    )
    return dict(rows.tuples())


def group_sections(events: Iterable[Event], untimed: dict | None = None) -> Terms:
    """The sections of one course by semester, soonest first. `events`: from class_events, `untimed`: from untimed_sections. Without those, someone could be put in the only section that has a time."""
    terms: dict[str, dict[str, Section]] = defaultdict(dict)
    for event in events:
        name = section_of(event.title)
        section = terms[event.semester].setdefault(name, Section(name))
        of = section.evenings if event.kind == "evening" else section.events
        of.append(event)
    for semester, sections in terms.items():
        for name, campus in (untimed or {}).get(semester, {}).items():
            like = next((s for s in sections.values() if s.location == campus), None)
            if like and name not in sections:
                sections[name] = Section(name, like=like.like or like)
    return {
        semester: sorted(
            sections.values(), key=lambda s: (not s.is_lecture, len(s.name), s.name)
        )
        for semester, sections in terms.items()
    }


def is_current(semester: str, sections: list[Section], exams: list[Event]) -> bool:
    """Until its last class, or its final exam. `exams`: those of the course."""
    now = datetime.now(timezone.utc)
    return any(section.ends_at >= now for section in sections) or any(
        exam.semester == semester and exam.end_datetime >= now for exam in exams
    )


def current_semester(db) -> str | None:
    """The semester that is on, or else the next one. Until that is posted, the last one."""
    ends_at = func.greatest(Event.end_datetime, RecurrenceRule.until)
    last = (
        select(Event.semester)
        .where(Event.kind == "class")
        .order_by(Event.start_datetime.desc())
        .limit(1)
    )
    return db.scalar(
        select(Event.semester)
        .outerjoin(Event.recurrence_rules)
        .where(Event.kind == "class", ends_at >= datetime.now(timezone.utc))
        .group_by(Event.semester)
        .order_by(func.min(Event.start_datetime))
        .limit(1)
    ) or db.scalar(last)


@dataclass
class Choice:
    chosen: list[Section]
    # What is still to pick: "section", "lecture" or None.
    needs: str | None = None
    # Picked before, but no longer offered.
    missing: list[str] = field(default_factory=list)


def resolve_choice(sections: list[Section], picked: list[str] | None) -> Choice:
    """What to show of one semester. Where there is only one option it needs no pick."""
    if picked == []:
        return Choice([])
    picks = [section for section in sections if section.name in (picked or [])]
    missing = [
        name for name in picked or [] if name not in {pick.name for pick in picks}
    ]

    campuses = {section.location for section in picks or sections}
    if len(campuses) > 1:
        return Choice([], "section", missing)

    chosen = []
    needs = None
    for kind, is_lecture in (("lecture", True), ("section", False)):
        options = [
            section
            for section in sections
            if section.location in campuses and section.is_lecture == is_lecture
        ]
        pick = next((option for option in options if option in picks), None)
        gone = any(Section(name).is_lecture == is_lecture for name in missing)
        if not pick and len(options) == 1 and not gone:
            pick = options[0]
        if pick:
            chosen.append(pick)
        elif options:
            needs = kind
    return Choice(chosen, needs, missing)


def resolve_choices(
    terms: Terms, picked: dict[str, list[str]] | None
) -> dict[str, Choice]:
    """The choice in each semester. A course picked in one semester is not taken in the others."""
    picked = picked or {}
    fallback = [] if any(picked.values()) else None
    return {
        semester: resolve_choice(sections, picked.get(semester, fallback))
        for semester, sections in terms.items()
    }


def event_ids(choices: dict[str, Choice], exams: list[Event]) -> set[int]:
    """The classes and the final exams of the chosen sections. `exams`: those of the course."""
    classes = {
        event.id
        for choice in choices.values()
        for section in choice.chosen
        for event in section.events
    }
    return classes | {
        exam.id
        for exam in exams
        if exam.semester in choices
        for section in choices[exam.semester].chosen
        if section.location == exam.location
        and section.name in (exam_sections(exam.title) or [section.name])
    }


def is_away(campuses: set[str]) -> bool:
    """Whether someone with classes on these campuses is far from nearly every event that we know of."""
    return bool(campuses) and not any(
        campus.startswith("Pittsburgh") for campus in campuses
    )


def campuses_of(terms_by_org: dict[int, list]) -> set[str]:
    """Where the chosen sections are, from schedule_sections."""
    return {
        section["location"]
        for terms in terms_by_org.values()
        for term in terms
        for section in term["sections"]
        if section["name"] in term["chosen"]
    }


def pick_section(sections: list[Section], picked: list[str], name: str) -> list[str]:
    """`picked` with this section in place of the one of its kind."""
    section = next(section for section in sections if section.name == name)
    kept = [
        other.name
        for other in sections
        if other.name in picked
        and other.location == section.location
        and other.is_lecture != section.is_lecture
    ]
    return sorted([*kept, name], key=lambda name: not Section(name).is_lecture)


def schedule_sections(db, schedule: Schedule) -> tuple[set[int], dict[int, list]]:
    """The events of the sections chosen in a schedule, with their final exams, and the sections to choose from by org id."""
    org_ids = [link.org_id for link in schedule.schedule_orgs]
    classes, exams = split_exams(class_events(db, org_ids, ALL_KINDS))
    untimed = {
        course.org_id: course.untimed
        for link in schedule.schedule_orgs
        for course in link.org.courses
    }
    chosen_ids = set()
    terms_by_org = {}
    for link in schedule.schedule_orgs:
        terms = group_sections(classes[link.org_id], untimed.get(link.org_id))
        choices = resolve_choices(terms, link.sections)
        chosen_ids |= event_ids(choices, exams[link.org_id])
        terms_by_org[link.org_id] = [
            {
                "semester": semester,
                "sections": [section.to_dict(with_rooms=True) for section in sections],
                "chosen": [section.name for section in choices[semester].chosen],
                "needs": choices[semester].needs,
                "missing": choices[semester].missing,
            }
            for semester, sections in terms.items()
            if is_current(semester, sections, exams[link.org_id])
        ]
    return chosen_ids, terms_by_org
