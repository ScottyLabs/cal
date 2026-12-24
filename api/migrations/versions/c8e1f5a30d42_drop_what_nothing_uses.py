"""drop what nothing uses

Revision ID: c8e1f5a30d42
Revises: b4d7e2a90c15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c8e1f5a30d42"
down_revision: Union[str, Sequence[str], None] = "b4d7e2a90c15"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_table("course_websites")
    op.drop_column("events", "occurrences_valid_through")
    op.drop_column("events", "last_occurrence_build_at")


def downgrade() -> None:
    timestamp = sa.DateTime(timezone=True)
    op.add_column("events", sa.Column("last_occurrence_build_at", timestamp))
    op.add_column("events", sa.Column("occurrences_valid_through", timestamp))
    op.create_table(
        "course_websites",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "course_id",
            sa.BigInteger(),
            sa.ForeignKey("courses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "agent_run_id",
            sa.BigInteger(),
            sa.ForeignKey("agent_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("url", sa.Text(), nullable=False),
        sa.UniqueConstraint("course_id", "url", name="course_websites_course_url_key"),
    )
    op.execute("ALTER TABLE course_websites ENABLE ROW LEVEL SECURITY")
