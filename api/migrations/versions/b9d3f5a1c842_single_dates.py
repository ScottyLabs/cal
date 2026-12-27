"""Changing and canceling single dates: what the host said, and which series goes on with which.

Revision ID: b9d3f5a1c842
Revises: a4c7e2d9f135

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b9d3f5a1c842"
down_revision: Union[str, Sequence[str], None] = "a4c7e2d9f135"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cancellations", sa.Column("message", sa.Text()))
    op.add_column("event_occurrences", sa.Column("moved_message", sa.Text()))
    op.add_column("events", sa.Column("follows_id", sa.BigInteger()))
    op.create_foreign_key(
        "events_follows_id_fkey",
        "events",
        "events",
        ["follows_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_events_follows_id", "events", ["follows_id"])


def downgrade() -> None:
    op.drop_column("events", "follows_id")
    op.drop_column("event_occurrences", "moved_message")
    op.drop_column("cancellations", "message")
