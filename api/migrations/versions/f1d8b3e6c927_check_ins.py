"""Who was there.

Revision ID: f1d8b3e6c927
Revises: e7c2a9d4b518

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f1d8b3e6c927"
down_revision: Union[str, Sequence[str], None] = "e7c2a9d4b518"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "check_ins",
        sa.Column("event_id", sa.BigInteger(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column(
            "at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("by_id", sa.BigInteger()),
        sa.PrimaryKeyConstraint("event_id", "day", "user_id", name="check_ins_pkey"),
        sa.ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            name="check_ins_event_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="check_ins_user_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["by_id"], ["users.id"], name="check_ins_by_id_fkey", ondelete="SET NULL"
        ),
    )
    op.create_index("check_ins_user_id_idx", "check_ins", ["user_id"])
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE check_ins ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("check_ins")
