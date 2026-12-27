"""The logos that clubs upload.

Revision ID: d5c9e2f74b16
Revises: c3e8a5d1f764

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d5c9e2f74b16"
down_revision: Union[str, Sequence[str], None] = "c3e8a5d1f764"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "logos",
        sa.Column("org_id", sa.BigInteger(), primary_key=True, autoincrement=False),
        sa.Column("jpeg", sa.LargeBinary(), nullable=False),
        sa.ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            name="logos_org_id_fkey",
            ondelete="CASCADE",
        ),
    )
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE logos ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("logos")
