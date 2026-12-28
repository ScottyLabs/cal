"""without unused columns

Revision ID: a3d9f6b1c824
Revises: c5e1a8d3f297

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a3d9f6b1c824"
down_revision: Union[str, Sequence[str], None] = "c5e1a8d3f297"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The code stopped reading them one release before this.
    op.drop_column("events", "event_type")
    op.drop_column("calendar_sources", "default_event_type")
    op.drop_column("calendar_sources", "updated_at")
    op.drop_column("users", "clerk_id")
    op.drop_column("user_saved_events", "google_event_id")
    # With its foreign key.
    op.drop_column("user_saved_events", "schedule_id")


def downgrade() -> None:
    # Without what was in them.
    op.add_column("events", sa.Column("event_type", sa.Text()))
    op.add_column("calendar_sources", sa.Column("default_event_type", sa.Text()))
    op.add_column(
        "calendar_sources",
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.add_column("users", sa.Column("clerk_id", sa.Text()))
    op.add_column("user_saved_events", sa.Column("google_event_id", sa.Text()))
    op.add_column("user_saved_events", sa.Column("schedule_id", sa.BigInteger()))
    op.create_foreign_key(
        "user_saved_events_schedule_id_fkey",
        "user_saved_events",
        "schedules",
        ["schedule_id"],
        ["id"],
        ondelete="CASCADE",
    )
