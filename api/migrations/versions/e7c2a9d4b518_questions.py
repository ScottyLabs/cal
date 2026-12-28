"""questions at sign-up

Revision ID: e7c2a9d4b518
Revises: d4b7e2f9a163

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "e7c2a9d4b518"
down_revision: Union[str, Sequence[str], None] = "d4b7e2f9a163"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = {
    "events": "questions",
    "user_saved_events": "answers",
    "going_dates": "answers",
}


def upgrade() -> None:
    for table, column in COLUMNS.items():
        op.add_column(table, sa.Column(column, JSONB()))


def downgrade() -> None:
    for table, column in COLUMNS.items():
        op.drop_column(table, column)
