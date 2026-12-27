from app.models.models import ScheduleOrg


def create_schedule_org(db, schedule_id: int, org_id: int):
    """
    Add an organization to a schedule.

    Args:
        db: Database session.
        schedule_id: ID of the schedule.
        org_id: ID of the organization.

    Returns:
        The created ScheduleOrg object.
    """
    # Check if the relationship already exists
    existing = (
        db.query(ScheduleOrg)
        .filter(ScheduleOrg.schedule_id == schedule_id, ScheduleOrg.org_id == org_id)
        .first()
    )

    if existing:
        return existing

    schedule_org = ScheduleOrg(schedule_id=schedule_id, org_id=org_id)
    db.add(schedule_org)
    db.flush()
    return schedule_org
