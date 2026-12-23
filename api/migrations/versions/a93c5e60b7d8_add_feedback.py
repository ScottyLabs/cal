"""add feedback

Revision ID: a93c5e60b7d8
Revises: e4b8d1f03a72
Create Date: 2026-12-23 18:00:00.000000

Holds what users send from the account menu. Purely additive.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a93c5e60b7d8"
down_revision: Union[str, Sequence[str], None] = "e4b8d1f03a72"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "feedback",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("page", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="feedback_user_id_fkey", ondelete="CASCADE"
        ),
    )
    # Supabase can expose new tables to its public anon key. With no policies, only the owner (the API) can read this one.
    op.execute("ALTER TABLE feedback ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("feedback")
