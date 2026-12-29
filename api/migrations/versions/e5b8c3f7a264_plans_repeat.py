"""An event can repeat before it has a time.

Revision ID: e5b8c3f7a264
Revises: c7d2e9a4b160

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "e5b8c3f7a264"
down_revision: Union[str, Sequence[str], None] = "c7d2e9a4b160"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("plans", sa.Column("repeats", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("plans", "repeats")
