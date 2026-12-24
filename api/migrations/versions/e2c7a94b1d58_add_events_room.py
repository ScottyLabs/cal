"""the room of a class

Revision ID: e2c7a94b1d58
Revises: e6b3d8f21a57
Create Date: 2026-12-24 12:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e2c7a94b1d58"
down_revision: Union[str, Sequence[str], None] = "e6b3d8f21a57"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("room", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("events", "room")
