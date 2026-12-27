"""One Google sync at a time for each person, without a lock that stays open while Google answers.

Revision ID: d7b2f4c8a913
Revises: c3e8a5d1f764

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d7b2f4c8a913"
down_revision: Union[str, Sequence[str], None] = "c3e8a5d1f764"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("syncing_since", sa.DateTime(timezone=True)))


def downgrade() -> None:
    op.drop_column("users", "syncing_since")
