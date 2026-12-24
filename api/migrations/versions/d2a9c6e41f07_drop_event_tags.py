"""drop event tags and orig_until

Revision ID: d2a9c6e41f07
Revises: c8e1f5a30d42

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d2a9c6e41f07"
down_revision: Union[str, Sequence[str], None] = "c8e1f5a30d42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_table("event_tags")
    op.drop_table("tags")
    op.drop_column("recurrence_rules", "orig_until")


def downgrade() -> None:
    op.add_column(
        "recurrence_rules", sa.Column("orig_until", sa.DateTime(timezone=True))
    )
    op.create_table(
        "tags",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.UniqueConstraint("name", name="tags_name_key"),
    )
    op.create_table(
        "event_tags",
        sa.Column(
            "event_id",
            sa.BigInteger(),
            sa.ForeignKey("events.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "tag_id",
            sa.BigInteger(),
            sa.ForeignKey("tags.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.execute("ALTER TABLE tags ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE event_tags ENABLE ROW LEVEL SECURITY")
