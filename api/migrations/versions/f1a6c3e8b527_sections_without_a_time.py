"""sections whose time is not known yet

Revision ID: f1a6c3e8b527
Revises: c5a1e7d49b02

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f1a6c3e8b527"
down_revision: Union[str, Sequence[str], None] = "c5a1e7d49b02"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("courses", sa.Column("untimed", postgresql.JSONB()))


def downgrade() -> None:
    op.drop_column("courses", "untimed")
