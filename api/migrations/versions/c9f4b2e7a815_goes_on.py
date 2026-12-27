"""an event that goes on as another one

Revision ID: c9f4b2e7a815
Revises: b5f1c8e3a746

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c9f4b2e7a815"
down_revision: Union[str, Sequence[str], None] = "b5f1c8e3a746"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("also_at", sa.Text()))
    # A link to an event that is gone still leads to what goes on with it.
    op.drop_constraint("events_follows_id_fkey", "events", type_="foreignkey")
    # Each part of a series names the first one now, and not the one before it.
    op.execute(
        """
        WITH RECURSIVE part AS (
            SELECT id, follows_id AS first FROM events WHERE follows_id IS NOT NULL
            UNION
            SELECT part.id, events.follows_id FROM part
            JOIN events ON events.id = part.first
            WHERE events.follows_id IS NOT NULL
        )
        UPDATE events SET follows_id = part.first FROM part
        WHERE part.id = events.id AND NOT EXISTS (
            SELECT FROM events before
            WHERE before.id = part.first AND before.follows_id IS NOT NULL
        )
        """
    )


def downgrade() -> None:
    op.execute(
        "UPDATE events SET follows_id = NULL WHERE follows_id NOT IN (SELECT id FROM events)"
    )
    op.create_foreign_key(
        "events_follows_id_fkey",
        "events",
        "events",
        ["follows_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.drop_column("events", "also_at")
