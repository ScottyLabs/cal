"""What people were asked when they answered a plan, the link of an online meeting, and accounts that can be deleted.

Revision ID: a4e8f2d6b135
Revises: a3d7e1c5f924

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "a4e8f2d6b135"
down_revision: Union[str, Sequence[str], None] = "a3d7e1c5f924"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SYNCED = "synced_events_user_id_fkey"


def _tie_synced_events(**on_delete) -> None:
    op.drop_constraint(SYNCED, "synced_events", type_="foreignkey")
    op.create_foreign_key(
        SYNCED,
        "synced_events",
        "users",
        ["user_id"],
        ["id"],
        onupdate="CASCADE",
        **on_delete,
    )


def upgrade() -> None:
    op.add_column(
        "plan_answers",
        sa.Column("asked", JSONB(), nullable=False, server_default="{}"),
    )
    op.add_column("events", sa.Column("meeting_url", sa.Text()))
    _tie_synced_events(ondelete="CASCADE")
    op.create_table(
        "deleted_accounts",
        sa.Column("who", sa.Text(), primary_key=True),
        sa.Column(
            "at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE deleted_accounts ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("deleted_accounts")
    _tie_synced_events()
    op.drop_column("events", "meeting_url")
    op.drop_column("plan_answers", "asked")
