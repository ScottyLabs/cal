"""what someone goes to by date and by title, club links, and what Google has

Revision ID: d5f1b3c86e42
Revises: c4e9a1d75b20
Create Date: 2026-12-23 23:45:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d5f1b3c86e42"
down_revision: Union[str, Sequence[str], None] = "c4e9a1d75b20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "going_dates",
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("event_id", sa.BigInteger(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("going", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("user_id", "event_id", "day", name="going_dates_pkey"),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="going_dates_user_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            name="going_dates_event_id_fkey",
            ondelete="CASCADE",
        ),
    )
    op.create_index("going_dates_event_id_idx", "going_dates", ["event_id"])
    op.create_table(
        "going_titles",
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("org_id", sa.BigInteger(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("user_id", "org_id", "title", name="going_titles_pkey"),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="going_titles_user_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            name="going_titles_org_id_fkey",
            ondelete="CASCADE",
        ),
    )
    # Supabase can expose new tables to its public anon key. With no policies, only the owner (the API) can read these.
    op.execute("ALTER TABLE going_dates ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE going_titles ENABLE ROW LEVEL SECURITY")

    op.add_column("organizations", sa.Column("website", sa.Text(), nullable=True))
    op.add_column("organizations", sa.Column("join_url", sa.Text(), nullable=True))
    op.add_column(
        "users", sa.Column("google_schedule_id", sa.BigInteger(), nullable=True)
    )
    op.add_column("synced_events", sa.Column("fingerprint", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("synced_events", "fingerprint")
    op.drop_column("users", "google_schedule_id")
    op.drop_column("organizations", "join_url")
    op.drop_column("organizations", "website")
    op.drop_table("going_titles")
    op.drop_table("going_dates")
