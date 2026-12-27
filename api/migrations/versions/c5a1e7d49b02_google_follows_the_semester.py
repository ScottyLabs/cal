"""Google gets the schedule of this semester, so none has to be remembered. Run this after the deploy.

Revision ID: c5a1e7d49b02
Revises: b3d8f0a2c561

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c5a1e7d49b02"
down_revision: Union[str, Sequence[str], None] = "b3d8f0a2c561"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column("users", "google_schedule_id")


def downgrade() -> None:
    op.add_column("users", sa.Column("google_schedule_id", sa.BigInteger()))
