"""Sign-ups: how many spots, until when, or on another site, and who said yes first. Events that are on no list.

Revision ID: e9b4f1c6a238
Revises: d7e2c9a4f610

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e9b4f1c6a238"
down_revision: Union[str, Sequence[str], None] = "d7e2c9a4f610"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("spots", sa.Integer()))
    op.add_column("events", sa.Column("signup_closes", sa.DateTime(timezone=True)))
    op.add_column("events", sa.Column("signup_url", sa.Text()))
    op.add_column(
        "events",
        sa.Column("is_listed", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.add_column(
        "going_dates",
        sa.Column(
            "answered_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )


def downgrade() -> None:
    op.drop_column("going_dates", "answered_at")
    op.drop_column("events", "is_listed")
    op.drop_column("events", "signup_url")
    op.drop_column("events", "signup_closes")
    op.drop_column("events", "spots")
