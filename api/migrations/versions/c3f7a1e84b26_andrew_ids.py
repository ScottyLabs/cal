"""andrew ids

Revision ID: c3f7a1e84b26
Revises: b8e2f6a40d95

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c3f7a1e84b26"
down_revision: Union[str, Sequence[str], None] = "b8e2f6a40d95"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("andrew_id", sa.Text()))
    op.create_unique_constraint("users_andrew_id_key", "users", ["andrew_id"])


def downgrade() -> None:
    op.drop_column("users", "andrew_id")
