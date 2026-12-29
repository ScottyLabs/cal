"""Which Google calendars someone shows goes with their account.

Revision ID: c9a5e3f1d764
Revises: b8e4d2c7f593

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "c9a5e3f1d764"
down_revision: Union[str, Sequence[str], None] = "b8e4d2c7f593"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("google_shown", JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "google_shown")
