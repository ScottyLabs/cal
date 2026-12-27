"""one more round of a google sync

Revision ID: c8f3a1d6e472
Revises: b6d2a9f4c851

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c8f3a1d6e472"
down_revision: Union[str, Sequence[str], None] = "b6d2a9f4c851"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "sync_again", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "sync_again")
