"""Who answers when they are free can say which of their classes they would skip.

Revision ID: b6e1f7c30d92
Revises: d4b7f2a9c516

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "b6e1f7c30d92"
down_revision: Union[str, Sequence[str], None] = "d4b7f2a9c516"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "plan_answers",
        sa.Column("skips", JSONB, nullable=False, server_default=sa.text("'{}'")),
    )


def downgrade() -> None:
    op.drop_column("plan_answers", "skips")
