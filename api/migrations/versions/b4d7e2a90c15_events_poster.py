"""the poster a host picked for an event

Revision ID: b4d7e2a90c15
Revises: f3a8c6d19b27
Create Date: 2026-12-24 16:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b4d7e2a90c15"
down_revision: Union[str, Sequence[str], None] = "f3a8c6d19b27"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("poster", sa.SmallInteger(), nullable=True))


def downgrade() -> None:
    op.drop_column("events", "poster")
