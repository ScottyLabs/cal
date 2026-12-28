"""what was canceled

Revision ID: a9e4c7b2d351
Revises: d4b7e2f9a163

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a9e4c7b2d351"
down_revision: Union[str, Sequence[str], None] = "d4b7e2f9a163"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cancellations", sa.Column("picture", sa.Text()))
    op.create_table(
        "canceled_pictures",
        sa.Column("picture", sa.Text(), primary_key=True),
        sa.Column("jpeg", sa.LargeBinary(), nullable=False),
    )
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE canceled_pictures ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("canceled_pictures")
    op.drop_column("cancellations", "picture")
