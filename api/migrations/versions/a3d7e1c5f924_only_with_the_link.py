"""The key in the link of an event that is not listed, whom a request to host is for, and what counts for a limit.

Revision ID: a3d7e1c5f924
Revises: f2d5b9c3e687

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a3d7e1c5f924"
down_revision: Union[str, Sequence[str], None] = "f2d5b9c3e687"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("link_key", sa.Text()))
    op.add_column("cancellations", sa.Column("link_key", sa.Text()))
    op.execute(
        "UPDATE events SET link_key = replace(gen_random_uuid()::text, '-', '') WHERE NOT is_listed"
    )

    op.add_column("event_hosts", sa.Column("andrew_id", sa.Text()))
    op.alter_column("event_hosts", "org_id", nullable=True)
    op.create_index("event_hosts_andrew_id_idx", "event_hosts", ["andrew_id"])
    op.create_check_constraint(
        "event_hosts_who_check",
        "event_hosts",
        "org_id IS NOT NULL OR (andrew_id IS NOT NULL AND NOT agreed)",
    )

    op.create_table(
        "actions",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("about", sa.BigInteger()),
        sa.Column(
            "at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="actions_user_id_fkey", ondelete="CASCADE"
        ),
    )
    op.create_index("actions_user_id_idx", "actions", ["user_id", "kind", "at"])
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE actions ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("actions")
    op.execute("DELETE FROM event_hosts WHERE org_id IS NULL")
    op.drop_constraint("event_hosts_who_check", "event_hosts")
    op.drop_index("event_hosts_andrew_id_idx", "event_hosts")
    op.alter_column("event_hosts", "org_id", nullable=False)
    op.drop_column("event_hosts", "andrew_id")
    op.drop_column("cancellations", "link_key")
    op.drop_column("events", "link_key")
