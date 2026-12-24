"""the logo of a club

Revision ID: e6b3d8f21a57
Revises: d5f1b3c86e42
Create Date: 2026-12-24 10:00:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e6b3d8f21a57"
down_revision: Union[str, Sequence[str], None] = "d5f1b3c86e42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("organizations", sa.Column("logo_url", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("organizations", "logo_url")
