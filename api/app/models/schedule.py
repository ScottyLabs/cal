from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import selectinload

from app.models.models import Schedule, ScheduleOrg, User
from app.utils.date import DEFAULT_TZ
from scraper.semester import upcoming_term

# People choose courses for the next semester from its registration on.
REGISTRATION = timedelta(days=60)


def term_name(semester: str) -> str:
    """ "Spring 2027" for "Spring_27"."""
    return semester.replace("_", " 20")


def this_semester() -> str:
    """The one that is on, or between semesters the next one."""
    return upcoming_term(datetime.now(DEFAULT_TZ).date()).replace(" 20", "_")


def _mine(db, user: User):
    return (
        db.query(Schedule)
        .filter(Schedule.user_id == user.id, Schedule.semester.isnot(None))
        .order_by(Schedule.id.desc())
        .options(selectinload(Schedule.schedule_orgs).joinedload(ScheduleOrg.org))
    )


def find_schedule(db, user: User, schedule_id: int | None = None) -> Schedule | None:
    """One of the person's schedules, or their newest."""
    schedules = _mine(db, user)
    if schedule_id is not None:
        schedules = schedules.filter(Schedule.id == schedule_id)
    return schedules.first()


def list_schedules(db, user: User) -> list[Schedule]:
    """Newest first"""
    return _mine(db, user).all()


def current_schedule(db, user: User) -> tuple[Schedule, bool]:
    """That of this semester, and whether it is new. It is made when it is first asked for: with the clubs of the one before, and the courses that were followed since registration."""
    semester = this_semester()
    of_now = _mine(db, user).filter(Schedule.semester == semester)
    if schedule := of_now.first():
        return schedule, False
    # Two tabs can both ask for it.
    db.get(User, user.id, with_for_update=True)
    if schedule := of_now.first():
        return schedule, False

    before = find_schedule(db, user)
    schedule = Schedule(
        user_id=user.id, semester=semester, name=term_name(semester), schedule_orgs=[]
    )
    db.add(schedule)
    db.flush()
    if before:
        recent = datetime.now(timezone.utc) - REGISTRATION
        schedule.schedule_orgs = [
            ScheduleOrg(org_id=link.org_id, sections=link.sections)
            for link in before.schedule_orgs
            if link.org.type != "COURSE" or link.created_at > recent
        ]
        # Other calendar apps go on with it by themselves.
        token, before.feed_token = before.feed_token, None
        db.flush()
        schedule.feed_token = token
        if user.google_schedule_id == before.id:
            user.google_schedule_id = schedule.id
    db.commit()
    db.expire_all()
    return find_schedule(db, user, schedule.id) or schedule, True
