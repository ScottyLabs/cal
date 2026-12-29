"""How long before each date the sign-ups close.

Revision ID: d8b4f2a6e913
Revises: a3d9f6b1c824

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d8b4f2a6e913"
down_revision: Union[str, Sequence[str], None] = "a3d9f6b1c824"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("signup_minutes", sa.Integer()))
    # On the clock of the event, which can have changed in between.
    op.execute(
        """
        UPDATE events
        SET signup_minutes = extract(epoch FROM
            (start_datetime AT TIME ZONE event_timezone)
            - (signup_closes AT TIME ZONE event_timezone)
        ) / 60
        WHERE signup_closes IS NOT NULL
        """
    )


def downgrade() -> None:
    op.drop_column("events", "signup_minutes")
