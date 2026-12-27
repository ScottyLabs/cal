"""Whether an event is a class, a final exam or something else, which until now only its source address said.

Revision ID: e1a9c4d7b263
Revises: d5c9e2f74b17

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e1a9c4d7b263"
down_revision: Union[str, Sequence[str], None] = "d5c9e2f74b17"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Nearly all rows are classes. As the first default they get it without being written.
    op.add_column(
        "events", sa.Column("kind", sa.Text(), nullable=False, server_default="class")
    )
    op.alter_column("events", "kind", server_default="event")
    op.execute(
        """
        UPDATE events
        SET kind = CASE source_url WHEN 'https://www.cmu.edu/hub/docs/final-exams.pdf' THEN 'exam' ELSE 'event' END
        WHERE source_url IS DISTINCT FROM 'https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/completeSchedule'
        """
    )
    op.create_check_constraint(
        "events_kind_check", "events", "kind IN ('class', 'exam', 'event')"
    )


def downgrade() -> None:
    op.drop_column("events", "kind")
