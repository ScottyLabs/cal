"""Emails: the ones to send, and which of them someone wants.

Revision ID: a4c7e2d9f135
Revises: e9b4f1c6a238

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "a4c7e2d9f135"
down_revision: Union[str, Sequence[str], None] = "e9b4f1c6a238"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SWITCHES = {
    "email_reminders": sa.false(),
    "email_week": sa.false(),
    "email_counts": sa.true(),
}


def upgrade() -> None:
    op.create_table(
        "emails",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("user_id", sa.BigInteger()),
        sa.Column("address", sa.Text()),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("html", sa.Text(), nullable=False),
        sa.Column("ics", sa.Text()),
        sa.Column("event_id", sa.BigInteger()),
        sa.Column("facts", JSONB(), nullable=False, server_default="{}"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("next_try", sa.DateTime(timezone=True)),
        sa.Column(
            "attempts", sa.Integer(), nullable=False, server_default=sa.text("0")
        ),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.Column("error", sa.Text()),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="emails_user_id_fkey", ondelete="CASCADE"
        ),
        sa.UniqueConstraint("key", name="emails_key_key"),
    )
    for column in ("next_try", "event_id", "user_id"):
        op.create_index(f"emails_{column}_idx", "emails", [column])
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE emails ENABLE ROW LEVEL SECURITY")
    for name, default in SWITCHES.items():
        op.add_column(
            "users",
            sa.Column(name, sa.Boolean(), nullable=False, server_default=default),
        )


def downgrade() -> None:
    for name in SWITCHES:
        op.drop_column("users", name)
    op.drop_table("emails")
