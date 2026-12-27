"""The websites of large courses that stay at the same address, and those of them that list office hours.

Office hours are read like those that course staff link themselves, by app/services/calendar_sync.py. Only a page that names the semester counts, so an old one adds nothing until it is updated.
"""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.models import AgentRun, CalendarSource, Course, Organization
from app.services.save_events import ensure_categories

CS = "https://www.cs.cmu.edu/"
SITES = {
    "10301": f"{CS}~mgormley/courses/10601/",
    "10315": f"{CS}~10315/",
    "10601": f"{CS}~mgormley/courses/10601/",
    "15110": f"{CS}~15110/",
    "15112": f"{CS}~112/",
    "15122": f"{CS}~15122/",
    "15150": f"{CS}~15150/",
    "15213": f"{CS}~213/",
    "15281": f"{CS}~15281/",
    "15410": f"{CS}~410/",
    "15411": f"{CS}~15411/",
    "15451": f"{CS}~15451/",
}
OFFICE_HOURS = {
    number: SITES[number]
    for number in ("10315", "15110", "15122", "15150", "15213", "15281", "15411")
} | {number: f"{SITES[number]}officehours.html" for number in ("10301", "10601")}


def read(today: date) -> dict[str, str]:
    return OFFICE_HOURS


def save(db: Session, run: AgentRun, office_hours: dict[str, str]) -> None:
    """Someone who runs the page of a course decides about its links, so those are left alone."""
    orgs = {
        course.course_number: course.org
        for course in db.scalars(select(Course).where(Course.course_number.in_(SITES)))
    }
    for number, org in orgs.items():
        org.website = org.website or SITES[number]
    linked = set(db.scalars(select(CalendarSource.org_id)))
    new: dict[Organization, str] = {
        orgs[number]: url
        for number, url in office_hours.items()
        if number in orgs and orgs[number].id not in linked and not orgs[number].admins
    }
    categories = ensure_categories(db, {org.id for org in new}, "Office Hours")
    db.add_all(
        CalendarSource(
            url=url,
            org_id=org.id,
            category_id=categories[org.id],
            default_event_type="ACADEMIC",
        )
        for org, url in new.items()
    )
