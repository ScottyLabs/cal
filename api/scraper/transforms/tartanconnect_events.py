from app.utils.date import infer_semester_from_datetime
from scraper.helpers.event import event_identity
from scraper.helpers.timezone import DEFAULT_TZ


def host_names(resources) -> dict[str, str]:
    """{group id: name} of every host."""
    return {r.metadata["group_id"]: r.event_host for r in resources}


NON_MEMBERS = "Open to Non-Members"
MEMBERS_ONLY = "Club Members Only"
# TartanConnect cuts long tags off with "...".
STUDENTS = {
    "All Students": "all students",
    "Undergraduate Students": "undergraduates",
    "Graduate Students": "graduate students",
}
TOPICS = {
    "Diversity, Equity, Inclusion and B...": "Diversity and inclusion",
    "Will not be recorded": None,
}


def describe(tags: list[str]) -> str | None:
    """Who can come, and on the next line the topics."""
    students = [
        name
        for start, name in STUDENTS.items()
        if any(tag.startswith(start) for tag in tags)
    ]
    if len(students) > 1:
        students = ["all students"]
    if MEMBERS_ONLY in tags:
        audience = "Members only."
    elif students and NON_MEMBERS in tags:
        audience = f"Open to {students[0]}. No membership required."
    elif students:
        audience = f"For {students[0]}."
    else:
        audience = "Open to everyone." if NON_MEMBERS in tags else None

    topics = [
        TOPICS.get(tag, tag.replace(" / ", " and "))
        for tag in tags
        if tag not in (NON_MEMBERS, MEMBERS_ONLY)
        and not tag.startswith(tuple(STUDENTS))
    ]
    lines = [audience, ", ".join(filter(None, topics))]
    return "\n".join(filter(None, lines)) or None


def build_events(resources, org_id_by_group, category_id_by_org):
    """One-time CLUB events, one per distinct event identity.

    Clubs sometimes post the same event twice (same title, time and place
    under two event IDs). Those share an identity, which the database allows
    once, so keep the lowest event ID.
    """
    events = {}
    for r in sorted(resources, key=lambda r: int(r.metadata["event_id"])):
        e = r.events[0]
        org_id = org_id_by_group[r.metadata["group_id"]]
        # The API's convention for non-SOC events, e.g. Fall_26.
        semester = infer_semester_from_datetime(e.start_datetime)
        identity = event_identity(
            org_id, r.event_name, semester, e.start_datetime, e.end_datetime, e.location
        )
        if identity in events:
            continue

        events[identity] = {
            "org_id": org_id,
            "title": r.event_name,
            "semester": semester,
            "start_datetime": e.start_datetime,
            "end_datetime": e.end_datetime,
            "location": e.location,
            "is_all_day": False,
            "event_timezone": str(DEFAULT_TZ),
            "category_id": category_id_by_org[org_id],
            "description": describe(r.categories),
            "event_type": "CLUB",
            "source_url": r.metadata["source_url"],
        }

    return list(events.values())
