"""import blocks

Revision ID: b7f2d5a8c364
Revises: a9e4c7b2d351

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b7f2d5a8c364"
down_revision: Union[str, Sequence[str], None] = "a9e4c7b2d351"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # A new name for called_off. That stays for now, because the old version writes to it while a deploy runs.
    op.create_table(
        "import_blocks",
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
        sa.Column("event_timezone", sa.Text(), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        sa.Column("source_url", sa.Text()),
        sa.Column("ical_uid", sa.Text()),
    )
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE import_blocks ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        INSERT INTO import_blocks (
            source, says_so, is_edited, said_at, org_id, title, semester,
            start_datetime, end_datetime, event_timezone, location, source_url, ical_uid
        )
        SELECT
            source, says_so, is_edited, said_at, org_id, title, semester,
            start_datetime, end_datetime, 'America/New_York', location, source_url, ical_uid
        FROM called_off
        """
    )


def downgrade() -> None:
    op.drop_table("import_blocks")
