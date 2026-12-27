"""course pages

Revision ID: d5b9c2f07a63
Revises: c3f7a1e84b26

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "d5b9c2f07a63"
down_revision: Union[str, Sequence[str], None] = "c3f7a1e84b26"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("calendar_sources", sa.Column("page", postgresql.JSONB()))


def downgrade() -> None:
    op.drop_column("calendar_sources", "page")
