"""cancellations

Revision ID: e8a4d6b13f90
Revises: d5b9c2f07a63

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e8a4d6b13f90"
down_revision: Union[str, Sequence[str], None] = "d5b9c2f07a63"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "cancellations",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("event_id", sa.BigInteger(), nullable=False),
        sa.Column("org_id", sa.BigInteger(), nullable=False),
        sa.Column("host", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        sa.Column("start_datetime", sa.DateTime(True), nullable=False),
        sa.Column("end_datetime", sa.DateTime(True), nullable=False),
        sa.Column("is_all_day", sa.Boolean(), nullable=False),
        sa.Column("event_timezone", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="cancellations_user_id_fkey",
            ondelete="CASCADE",
        ),
    )
    op.create_index(
        "cancellations_user_id_idx", "cancellations", ["user_id", "start_datetime"]
    )
    op.create_index("cancellations_event_id_idx", "cancellations", ["event_id"])
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE cancellations ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("cancellations")
