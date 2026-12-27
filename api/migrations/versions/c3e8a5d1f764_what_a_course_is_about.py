"""What a course is about: its units, description and what it requires.

Revision ID: c3e8a5d1f764
Revises: b9d3f5a1c842

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "c3e8a5d1f764"
down_revision: Union[str, Sequence[str], None] = "b9d3f5a1c842"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("courses", sa.Column("about", postgresql.JSONB()))


def downgrade() -> None:
    op.drop_column("courses", "about")
