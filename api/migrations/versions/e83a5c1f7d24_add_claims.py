"""requests to run a club or course, or to add a club

Revision ID: e83a5c1f7d24
Revises: d5f1b3c86e42
Create Date: 2026-12-24 12:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e83a5c1f7d24"
down_revision: Union[str, Sequence[str], None] = "d5f1b3c86e42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "claims",
        sa.Column("id", sa.BigInteger(), sa.Identity(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("org_id", sa.BigInteger(), nullable=True),
        sa.Column("name", sa.Text(), nullable=True),
        sa.Column("kind", sa.Text(), nullable=True),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default="pending", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("decided_by", sa.BigInteger(), nullable=True),
        sa.Column("decided_at", sa.DateTime(True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="claims_pkey"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="claims_user_id_fkey", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            name="claims_org_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["decided_by"],
            ["users.id"],
            name="claims_decided_by_fkey",
            ondelete="SET NULL",
        ),
    )
    op.create_index(
        "claims_pending_org_key",
        "claims",
        ["org_id", "user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        "claims_pending_name_key",
        "claims",
        [sa.text("lower(name)"), "user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending' AND org_id IS NULL"),
    )
    # Supabase can expose new tables to its public anon key. With no policies, only the owner (the API) can read this one.
    op.execute("ALTER TABLE claims ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("claims")
