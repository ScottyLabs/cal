import datetime

from scraper.helpers.event import event_identity, group_soc_rows
from scraper.helpers.recurrence import build_rrule_from_parts, parse_soc_time
from scraper.helpers.timezone import timezone_from_location

SOC_SOURCE_URL = "https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/completeSchedule"


def is_lecture_section(section: str) -> bool:
    return section.upper().startswith("LEC")


def lecture_campuses(soc_rows) -> set:
    """The (course, semester, campus) combinations that have a Lec section."""
    return {
        (soc.course_num, soc.semester, soc.location)
        for soc in soc_rows
        if is_lecture_section(soc.lecture_section)
    }


def section_category(section: str, campus_has_lecture: bool) -> str:
    """A lettered section is a recitation only where its course also has a Lec
    section on the same campus. Otherwise it is the class itself, e.g. 21-120 W
    in Doha meets five days a week while the Lec is in Pittsburgh."""
    if campus_has_lecture and not is_lecture_section(section):
        return "Recitations"
    return "Lectures"


def orgs_by_category(soc_rows, org_id_by_key) -> dict:
    """{category name: ids of the orgs that need it}"""
    with_lecture = lecture_campuses(soc_rows)
    orgs = {"Lectures": set(), "Recitations": set()}
    for soc in soc_rows:
        campus = (soc.course_num, soc.semester, soc.location)
        name = section_category(soc.lecture_section, campus in with_lecture)
        orgs[name].add(org_id_by_key[(soc.course_num, soc.semester)])
    return orgs


def build_events_and_rrules(
    soc_rows,
    org_id_by_key,
    category_ids,
    agent_run_id,
):
    """category_ids is {category name: {org_id: category_id}}."""
    grouped = group_soc_rows(soc_rows)
    with_lecture = lecture_campuses(soc_rows)

    events = []
    rrules = []

    for (
        course_num,
        lecture_section,
        semester,
        time_start,
        time_end,
        location,
    ), rows in grouped.items():
        soc0 = rows[0]
        org_id = org_id_by_key[(course_num, semester)]

        category = section_category(
            lecture_section, (course_num, semester, location) in with_lecture
        )
        category_id = category_ids[category][org_id]

        tz = timezone_from_location(location)

        start_dt = datetime.datetime.combine(
            soc0.sem_start,
            parse_soc_time(time_start),
            tzinfo=tz,
        )
        end_dt = datetime.datetime.combine(
            soc0.sem_start,
            parse_soc_time(time_end),
            tzinfo=tz,
        )

        title = f"{course_num} {lecture_section}"
        description = f"{soc0.course_name} :: {course_num} {lecture_section}"

        identity = event_identity(
            org_id,
            title,
            semester,
            start_dt,
            end_dt,
            location,
        )

        event = {
            "org_id": org_id,
            "title": title,
            "semester": semester,
            "start_datetime": start_dt,
            "end_datetime": end_dt,
            "location": location,
            "is_all_day": False,
            "event_timezone": str(tz),
            "category_id": category_id,
            "agent_run_id": agent_run_id,
            "description": description,
            "event_type": "ACADEMIC",
            "source_url": SOC_SOURCE_URL,
            "_identity": identity,  # runtime-only
        }

        events.append(event)

        all_days = set()
        for soc in rows:
            all_days.update(soc.lecture_days)

        rrule = build_rrule_from_parts(
            lecture_days="".join(sorted(all_days)),
            sem_start=soc0.sem_start,
            sem_end=soc0.sem_end,
            start_time=parse_soc_time(time_start),
            tz=tz,
            days_off=soc0.days_off,
        )

        if rrule:
            rrule["_identity"] = identity
            rrules.append(rrule)

    assert len(events) == len(rrules)
    return events, rrules
