"""academic dates

Revision ID: a9d3e5b17c42
Revises: f4a7c2d81b69

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a9d3e5b17c42"
down_revision: Union[str, Sequence[str], None] = "f4a7c2d81b69"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "academic_dates",
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("name", sa.Text(), primary_key=True),
        sa.Column("note", sa.Text()),
    )
    op.execute("ALTER TABLE academic_dates ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("academic_dates")
