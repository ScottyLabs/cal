"""places

Revision ID: d7e2c9a4f610
Revises: f1a6c3e8b527

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d7e2c9a4f610"
down_revision: Union[str, Sequence[str], None] = "f1a6c3e8b527"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "places",
        sa.Column("code", sa.Text(), primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("name", sa.Text()),
        sa.Column("type", sa.Text()),
        sa.Column("building", sa.Text()),
        sa.Column("floor", sa.Text()),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("door", sa.Text()),
    )
    op.create_table(
        "walks",
        sa.Column("start", sa.Text(), primary_key=True),
        sa.Column("end", sa.Text(), primary_key=True),
        sa.Column("meters", sa.BigInteger()),
        sa.Column("asked_at", sa.DateTime(True), nullable=False),
    )
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE places ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE walks ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("walks")
    op.drop_table("places")
