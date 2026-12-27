"""A second host of an event.

Revision ID: d5c9e2f74b17
Revises: d5c9e2f74b16

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d5c9e2f74b17"
down_revision: Union[str, Sequence[str], None] = "d5c9e2f74b16"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "event_hosts",
        sa.Column("event_id", sa.BigInteger(), primary_key=True, autoincrement=False),
        sa.Column("org_id", sa.BigInteger(), nullable=False),
        sa.Column("agreed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            name="event_hosts_event_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            name="event_hosts_org_id_fkey",
            ondelete="CASCADE",
        ),
    )
    op.create_index("event_hosts_org_id_idx", "event_hosts", ["org_id"])
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE event_hosts ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("event_hosts")
