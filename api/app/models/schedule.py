from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import joinedload

from app.models.models import Course, Organization, Schedule, ScheduleOrg, User
from app.services.db import starts_to_write
from app.utils.date import DEFAULT_TZ
from scraper.semester import upcoming_term

# People choose courses for the next semester from its registration on.
REGISTRATION = timedelta(days=60)
# From the last class to the last exam.
FINALS = timedelta(days=14)


def term_name(semester: str) -> str:
    """ "Spring 2027" for "Spring_27"."""
    return semester.replace("_", " 20")


def this_semester() -> str:
    """The one that is on, until its finals are over, and then the next one."""
    today = datetime.now(DEFAULT_TZ).date()
    return upcoming_term(today - FINALS).replace(" 20", "_")


def _goes_on(link: ScheduleOrg, semester: str) -> bool:
    """Clubs do. A course does when a section was chosen for this semester, or when it was followed since registration and none was chosen for another."""
    if link.org.type != "COURSE":
        return True
    if link.sections:
        return bool(link.sections.get(semester))
    return link.created_at > datetime.now(timezone.utc) - REGISTRATION


# What schedule_sections needs, in the same query.
WITH_HOSTS = (
    joinedload(Schedule.schedule_orgs)
    .joinedload(ScheduleOrg.org)
    .joinedload(Organization.courses)
    .load_only(Course.org_id, Course.untimed)
)


def _mine(db, user: User):
    return (
        db.query(Schedule)
        .filter(Schedule.user_id == user.id, Schedule.semester.isnot(None))
        .order_by(Schedule.id.desc())
    )


def find_schedule(db, user: User, schedule_id: int | None = None) -> Schedule | None:
    """One of the person's schedules, or their newest."""
    schedules = _mine(db, user).options(WITH_HOSTS)
    if schedule_id is not None:
        schedules = schedules.filter(Schedule.id == schedule_id)
    return schedules.first()


def add_to_schedule(db, schedule: Schedule, org_id: int) -> ScheduleOrg:
    """The course or club in a schedule, added if it is not there yet."""
    link = db.get(ScheduleOrg, (schedule.id, org_id))
    if not link:
        link = ScheduleOrg(schedule_id=schedule.id, org_id=org_id)
        db.add(link)
        db.flush()
    return link


def list_schedules(db, user: User) -> list[Schedule]:
    """Newest first"""
    return _mine(db, user).all()


def current_schedule(db, user: User) -> Schedule:
    """That of this semester. It is made when it is first asked for: with what goes on from the one before."""
    semester = this_semester()
    of_now = _mine(db, user).options(WITH_HOSTS).filter(Schedule.semester == semester)
    if schedule := of_now.first():
        return schedule
    starts_to_write(db)
    # Two tabs can both ask for it.
    db.get(User, user.id, with_for_update={"key_share": True})
    if schedule := of_now.first():
        return schedule

    before = find_schedule(db, user)
    schedule = Schedule(
        user_id=user.id,
        semester=semester,
        name=term_name(semester),
        schedule_orgs=[],
        setup="term" if before and before.schedule_orgs else "first",
    )
    db.add(schedule)
    db.flush()
    if before:
        schedule.schedule_orgs = [
            ScheduleOrg(org_id=link.org_id, sections=link.sections)
            for link in before.schedule_orgs
            if _goes_on(link, semester)
        ]
        # Other calendar apps go on with it by themselves.
        token, before.feed_token = before.feed_token, None
        db.flush()
        schedule.feed_token = token
    db.commit()
    db.expire_all()
    return find_schedule(db, user, schedule.id) or schedule
