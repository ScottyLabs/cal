"""A linked calendar cannot be switched off.

Revision ID: c7d2e9a4b160
Revises: f3a9d6c2e851

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c7d2e9a4b160"
down_revision: Union[str, Sequence[str], None] = "f3a9d6c2e851"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column("calendar_sources", "active")


def downgrade() -> None:
    op.add_column(
        "calendar_sources",
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
