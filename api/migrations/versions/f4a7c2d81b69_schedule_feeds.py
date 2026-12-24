"""schedule feeds

Revision ID: f4a7c2d81b69
Revises: e7b4d1c93a56

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f4a7c2d81b69"
down_revision: Union[str, Sequence[str], None] = "e7b4d1c93a56"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("schedules", sa.Column("feed_token", sa.Text()))
    op.create_unique_constraint("schedules_feed_token_key", "schedules", ["feed_token"])


def downgrade() -> None:
    op.drop_column("schedules", "feed_token")
