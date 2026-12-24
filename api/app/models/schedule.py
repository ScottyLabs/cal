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


def create_schedule(db, user_id: int, name: str):
    """
    Create a new schedule in the database.

    Args:
        db: Database session.
        user_id: ID of the user.
        name: Name of the schedule.

    Returns:
        The created Schedule object.
    """
    schedule = Schedule(user_id=user_id, name=name)
    db.add(schedule)
    return schedule


def delete_schedule(db, schedule_id: int):
    """
    Delete a schedule from the database.

    Args:
        db: Database session.
        schedule_id: ID of the schedule to delete.

    Returns:
        True if deleted, False if not found.
    """
    schedule = db.query(Schedule).filter(Schedule.id == schedule_id).first()
    if schedule:
        db.delete(schedule)
        return True
    return False
