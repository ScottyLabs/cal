"""canceled posters

Revision ID: d4b7e2f9a163
Revises: c8f3a1d6e472

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d4b7e2f9a163"
down_revision: Union[str, Sequence[str], None] = "c8f3a1d6e472"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cancellations", sa.Column("poster", sa.SmallInteger()))


def downgrade() -> None:
    op.drop_column("cancellations", "poster")
