"""without called_off

Revision ID: c5e1a8d3f297
Revises: b7f2d5a8c364

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c5e1a8d3f297"
down_revision: Union[str, Sequence[str], None] = "b7f2d5a8c364"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # It is import_blocks since the last migration, and nothing reads it any more.
    op.drop_table("called_off")


def downgrade() -> None:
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
    op.execute("ALTER TABLE called_off ENABLE ROW LEVEL SECURITY")
