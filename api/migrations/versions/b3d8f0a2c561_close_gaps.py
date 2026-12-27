"""one schedule per semester, uploaded posters, moved dates, answered feedback

Revision ID: b3d8f0a2c561
Revises: e8a4d6b13f90

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b3d8f0a2c561"
down_revision: Union[str, Sequence[str], None] = "e8a4d6b13f90"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("feedback", sa.Column("done_at", sa.DateTime(True)))
    op.add_column("event_occurrences", sa.Column("moved_from", sa.DateTime(True)))
    op.add_column("events", sa.Column("picture", sa.Text()))
    op.create_table(
        "event_pictures",
        sa.Column("event_id", sa.BigInteger(), primary_key=True),
        sa.Column("jpeg", sa.LargeBinary(), nullable=False),
        sa.ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            name="event_pictures_event_id_fkey",
            ondelete="CASCADE",
        ),
    )
    op.execute("ALTER TABLE event_pictures ENABLE ROW LEVEL SECURITY")

    op.add_column("schedules", sa.Column("semester", sa.Text()))
    # Of the semester that was on or next when it was made. Of several, the one with the most in it.
    op.execute(
        """
        WITH made AS (
            SELECT id, user_id, created_at AT TIME ZONE 'America/New_York' AS at
            FROM schedules
        ), named AS (
            SELECT id, user_id, CASE
                WHEN extract(month FROM at) < 5 THEN 'Spring_' || to_char(at, 'YY')
                WHEN at >= make_date(extract(year FROM at)::int, 12, 19)
                    THEN 'Spring_' || to_char(at + interval '1 year', 'YY')
                ELSE 'Fall_' || to_char(at, 'YY')
            END AS semester
            FROM made
        ), ranked AS (
            SELECT id, semester, row_number() OVER (
                PARTITION BY user_id, semester
                ORDER BY (
                    SELECT count(*) FROM schedule_orgs o WHERE o.schedule_id = named.id
                ) DESC, id DESC
            ) AS place
            FROM named
        )
        UPDATE schedules SET semester = ranked.semester
        FROM ranked WHERE ranked.id = schedules.id AND ranked.place = 1
        """
    )
    op.create_index(
        "schedules_user_semester_key", "schedules", ["user_id", "semester"], unique=True
    )


def downgrade() -> None:
    op.drop_index("schedules_user_semester_key", "schedules")
    op.drop_column("schedules", "semester")
    op.drop_table("event_pictures")
    op.drop_column("events", "picture")
    op.drop_column("event_occurrences", "moved_from")
    op.drop_column("feedback", "done_at")
