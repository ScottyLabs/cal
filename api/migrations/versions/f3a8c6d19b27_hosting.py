"""guest lists, people as hosts, and since when someone goes to a meeting

Revision ID: f3a8c6d19b27
Revises: e2c7a94b1d58
Create Date: 2026-12-24 12:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f3a8c6d19b27"
down_revision: Union[str, Sequence[str], None] = "e2c7a94b1d58"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "events",
        sa.Column(
            "guest_list", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )
    op.add_column("organizations", sa.Column("person_name", sa.Text(), nullable=True))
    op.add_column(
        "going_titles",
        sa.Column(
            "saved_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )


def downgrade() -> None:
    op.drop_column("going_titles", "saved_at")
    op.drop_column("organizations", "person_name")
    op.drop_column("events", "guest_list")
