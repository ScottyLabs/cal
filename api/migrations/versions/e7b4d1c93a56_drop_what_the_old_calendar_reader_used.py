"""drop what the old calendar reader used

Revision ID: e7b4d1c93a56
Revises: d2a9c6e41f07

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e7b4d1c93a56"
down_revision: Union[str, Sequence[str], None] = "d2a9c6e41f07"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TIMESTAMP = sa.DateTime(timezone=True)
EVENTS = (
    sa.Column("ical_sequence", sa.BigInteger()),
    sa.Column("ical_last_modified", TIMESTAMP),
)
CALENDAR_SOURCES = (
    sa.Column("notes", sa.Text()),
    sa.Column("deletion_policy", sa.Text(), server_default="hard", nullable=False),
    sa.Column("all_day_handling", sa.Text(), server_default="local", nullable=False),
    sa.Column("horizon_days", sa.BigInteger(), server_default="180", nullable=False),
    sa.Column("sync_mode", sa.Text(), server_default="delta", nullable=False),
    sa.Column("etag", sa.Text()),
    sa.Column("last_modified_hdr", TIMESTAMP),
    sa.Column("content_hash", sa.Text()),
    sa.Column("locked_at", TIMESTAMP),
    sa.Column("lock_owner", sa.Text()),
)


def upgrade() -> None:
    op.drop_table("recurrence_overrides")
    for column in EVENTS:
        op.drop_column("events", column.name)
    for column in CALENDAR_SOURCES:
        op.drop_column("calendar_sources", column.name)


def downgrade() -> None:
    for column in EVENTS:
        op.add_column("events", column)
    for column in CALENDAR_SOURCES:
        op.add_column("calendar_sources", column)
    op.create_table(
        "recurrence_overrides",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "rrule_id",
            sa.BigInteger(),
            sa.ForeignKey("recurrence_rules.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("frequency", sa.Text(), nullable=False),
        sa.Column("interval", sa.BigInteger(), nullable=False),
        sa.Column("by_day", sa.ARRAY(sa.Text())),
        sa.Column("by_month", sa.SmallInteger()),
        sa.Column("by_month_day", sa.SmallInteger()),
        sa.Column("new_start", TIMESTAMP),
        sa.Column("new_end", TIMESTAMP),
        sa.Column("new_title", sa.Text()),
        sa.Column("new_description", sa.Text()),
        sa.Column("new_location", sa.Text()),
    )
    op.execute("ALTER TABLE recurrence_overrides ENABLE ROW LEVEL SECURITY")
