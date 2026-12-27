"""Finding a time: events that have none yet, and when people are not free.

Revision ID: d4e1b7c83a52
Revises: c3e8a5d1f764

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "d4e1b7c83a52"
down_revision: Union[str, Sequence[str], None] = "c3e8a5d1f764"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _now(name: str) -> sa.Column:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=False,
        server_default=sa.text("now()"),
    )


def upgrade() -> None:
    op.create_table(
        "plans",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("token", sa.Text(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("category_id", sa.BigInteger()),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("poster", sa.SmallInteger()),
        sa.Column("minutes", sa.SmallInteger(), nullable=False),
        sa.Column("first_day", sa.Date(), nullable=False),
        sa.Column("last_day", sa.Date(), nullable=False),
        sa.Column("day_start", sa.SmallInteger(), nullable=False),
        sa.Column("day_end", sa.SmallInteger(), nullable=False),
        sa.Column("event_timezone", sa.Text(), nullable=False),
        _now("created_at"),
        _now("widened_at"),
        sa.Column("event_id", sa.BigInteger()),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="plans_user_id_fkey", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            name="plans_category_id_fkey",
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("token", name="plans_token_key"),
    )
    op.create_index("plans_user_id_idx", "plans", ["user_id"])
    op.create_index("plans_category_id_idx", "plans", ["category_id"])
    op.create_table(
        "plan_answers",
        sa.Column("plan_id", sa.BigInteger(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("busy", JSONB(), nullable=False),
        _now("answered_at"),
        sa.PrimaryKeyConstraint("plan_id", "user_id", name="plan_answers_pkey"),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["plans.id"],
            name="plan_answers_plan_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name="plan_answers_user_id_fkey",
            ondelete="CASCADE",
        ),
    )
    op.create_index("plan_answers_user_id_idx", "plan_answers", ["user_id"])
    # As for every other table: only the API reads them, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE plans ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE plan_answers ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("plan_answers")
    op.drop_table("plans")
