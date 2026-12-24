"""secure four tables, index occurrences by org

Revision ID: b7d2f4a81c36
Revises: a93c5e60b7d8
Create Date: 2026-12-23 20:30:00.000000

Supabase lets its public anon key read and write any table without row level
security, and these four had none. The API owns the tables, so it is not
affected. The index serves an org's page, which scanned every occurrence.
"""

from typing import Sequence, Union

from alembic import op

revision: str = "b7d2f4a81c36"
down_revision: Union[str, Sequence[str], None] = "a93c5e60b7d8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE alembic_version ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE course_websites ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE recurrence_overrides ENABLE ROW LEVEL SECURITY")
    op.create_index(
        "event_occurrences_org_id_start_datetime_idx",
        "event_occurrences",
        ["org_id", "start_datetime"],
    )


def downgrade() -> None:
    op.drop_index(
        "event_occurrences_org_id_start_datetime_idx", table_name="event_occurrences"
    )
    op.execute("ALTER TABLE agent_runs DISABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE alembic_version DISABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE course_websites DISABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE recurrence_overrides DISABLE ROW LEVEL SECURITY")
