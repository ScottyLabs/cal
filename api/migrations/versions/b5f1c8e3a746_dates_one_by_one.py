"""events that are held date by date

Revision ID: b5f1c8e3a746
Revises: f2d5b9c3e687

"""

from typing import Sequence, Union

from alembic import op

revision: str = "b5f1c8e3a746"
down_revision: Union[str, Sequence[str], None] = "f2d5b9c3e687"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Until now they were stored as weekly, once, with all of their dates added."""
    op.execute("ALTER TABLE recurrence_rules ALTER COLUMN frequency DROP NOT NULL")
    op.execute(
        """
        INSERT INTO recurrence_rdates (rrule_id, rdate)
        SELECT id, start_datetime FROM recurrence_rules
        WHERE count = 1 AND id IN (SELECT rrule_id FROM recurrence_rdates)
        EXCEPT SELECT rrule_id, rdate FROM recurrence_rdates
        """
    )
    op.execute(
        """
        UPDATE recurrence_rules SET frequency = NULL, count = NULL
        WHERE count = 1 AND id IN (SELECT rrule_id FROM recurrence_rdates)
        """
    )


def downgrade() -> None:
    op.execute(
        "UPDATE recurrence_rules SET frequency = 'WEEKLY', count = 1 WHERE frequency IS NULL"
    )
    op.execute("ALTER TABLE recurrence_rules ALTER COLUMN frequency SET NOT NULL")
