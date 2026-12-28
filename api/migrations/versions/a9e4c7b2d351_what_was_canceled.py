"""what was canceled

Revision ID: a9e4c7b2d351
Revises: d4b7e2f9a163

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a9e4c7b2d351"
down_revision: Union[str, Sequence[str], None] = "d4b7e2f9a163"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cancellations", sa.Column("picture", sa.Text()))
    op.create_table(
        "canceled_pictures",
        sa.Column("picture", sa.Text(), primary_key=True),
        sa.Column("jpeg", sa.LargeBinary(), nullable=False),
    )
    op.create_table(
        "called_off",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("source", sa.Text()),
        sa.Column("says_so", sa.Boolean(), nullable=False),
        sa.Column("is_edited", sa.Boolean(), nullable=False),
        sa.Column(
            "said_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "org_id",
            sa.BigInteger(),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("semester", sa.Text(), nullable=False),
        sa.Column("start_datetime", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_datetime", sa.DateTime(timezone=True), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        sa.Column("source_url", sa.Text()),
        sa.Column("ical_uid", sa.Text()),
    )
    # As for every other table: only the API reads them, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE canceled_pictures ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE called_off ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("called_off")
    op.drop_table("canceled_pictures")
    op.drop_column("cancellations", "picture")
