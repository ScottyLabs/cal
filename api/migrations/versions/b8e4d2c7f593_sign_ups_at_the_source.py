"""The link where an imported event wants people to sign up.

Revision ID: b8e4d2c7f593
Revises: a6f3b8d1e472

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "b8e4d2c7f593"
down_revision: Union[str, Sequence[str], None] = "a6f3b8d1e472"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("source_signup_url", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("events", "source_signup_url")
