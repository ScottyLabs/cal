from sqlalchemy.orm import selectinload

from app.models.models import Schedule, ScheduleOrg, User


def find_schedule(db, user: User, schedule_id: int | None = None) -> Schedule | None:
    """One of the person's schedules, or their first."""
    schedules = (
        db.query(Schedule)
        .filter(Schedule.user_id == user.id)
        .order_by(Schedule.id)
        .options(selectinload(Schedule.schedule_orgs).joinedload(ScheduleOrg.org))
    )
    if schedule_id is not None:
        schedules = schedules.filter(Schedule.id == schedule_id)
    return schedules.first()
