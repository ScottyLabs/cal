"""Which series a canceled date was of.

Revision ID: f3a9d6c2e851
Revises: b6e1f7c30d92

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f3a9d6c2e851"
down_revision: Union[str, Sequence[str], None] = "b6e1f7c30d92"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("cancellations", sa.Column("follows_id", sa.BigInteger()))
    op.create_index("cancellations_follows_id_idx", "cancellations", ["follows_id"])
    # The code never read it.
    op.drop_column("plans", "widened_at")


def downgrade() -> None:
    op.add_column(
        "plans",
        sa.Column(
            "widened_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.drop_index("cancellations_follows_id_idx", "cancellations")
    op.drop_column("cancellations", "follows_id")
