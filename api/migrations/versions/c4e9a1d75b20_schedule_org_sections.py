"""remember the class sections picked in a schedule

Revision ID: c4e9a1d75b20
Revises: b7d2f4a81c36
Create Date: 2026-12-23 22:00:00.000000

One nullable column on an existing table: no rows change, and the table keeps
its row level security.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "c4e9a1d75b20"
down_revision: Union[str, Sequence[str], None] = "b7d2f4a81c36"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("schedule_orgs", sa.Column("sections", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("schedule_orgs", "sections")
