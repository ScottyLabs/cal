"""setup

Revision ID: b6d2a9f4c851
Revises: a3d7e1c5f924

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b6d2a9f4c851"
down_revision: Union[str, Sequence[str], None] = "a3d7e1c5f924"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("schedules", sa.Column("setup", sa.Text(), nullable=True))
    # Whoever left it in another browser is asked again. Nobody can tell them from those who skipped it.
    op.execute(
        """
        UPDATE schedules SET setup = 'first'
        WHERE id IN (
            SELECT max(id) FROM schedules WHERE semester IS NOT NULL GROUP BY user_id
        )
        AND NOT EXISTS (
            SELECT FROM schedule_orgs WHERE schedule_orgs.schedule_id = schedules.id
        )
        """
    )


def downgrade() -> None:
    op.drop_column("schedules", "setup")
