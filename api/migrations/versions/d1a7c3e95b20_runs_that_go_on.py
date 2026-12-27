"""Runs of the scraper that go on after a restart, and the pages they read.

Revision ID: d1a7c3e95b20
Revises: c3e8a5d1f764

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "d1a7c3e95b20"
down_revision: Union[str, Sequence[str], None] = "c3e8a5d1f764"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("agent_runs", sa.Column("finished_at", sa.DateTime(timezone=True)))
    op.add_column("agent_runs", sa.Column("claimed_until", sa.DateTime(timezone=True)))
    op.add_column("agent_runs", sa.Column("error", sa.Text()))
    op.add_column(
        "agent_runs",
        sa.Column(
            "numbers",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'"),
        ),
    )
    # Until now a run was only written down once it was done.
    op.execute("UPDATE agent_runs SET finished_at = created_at")
    op.create_index(
        "agent_runs_unfinished_key",
        "agent_runs",
        ["agent_version"],
        unique=True,
        postgresql_where=sa.text("finished_at IS NULL"),
    )
    op.create_index(
        "agent_runs_agent_version_finished_at_idx",
        "agent_runs",
        ["agent_version", "finished_at"],
    )
    op.create_table(
        "scrape_pages",
        sa.Column("job", sa.Text(), primary_key=True),
        sa.Column("address", sa.Text(), primary_key=True),
        sa.Column("body", sa.LargeBinary(), nullable=False),
        sa.Column("content_type", sa.Text()),
        sa.Column("etag", sa.Text()),
        sa.Column("last_modified", sa.Text()),
        sa.Column("read_at", sa.DateTime(timezone=True)),
        sa.Column("saved_at", sa.DateTime(timezone=True)),
        sa.Column("saved_with", sa.Text()),
    )
    op.execute("ALTER TABLE scrape_pages ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("scrape_pages")
    op.drop_index("agent_runs_agent_version_finished_at_idx", "agent_runs")
    op.drop_index("agent_runs_unfinished_key", "agent_runs")
    for column in ("numbers", "error", "claimed_until", "finished_at"):
        op.drop_column("agent_runs", column)
