"""Which reports are only for site admins.

Revision ID: a6f3b8d1e472
Revises: c7d2e9a4b160

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a6f3b8d1e472"
down_revision: Union[str, Sequence[str], None] = "c7d2e9a4b160"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "feedback",
        sa.Column("is_unsafe", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("feedback", "is_unsafe")
