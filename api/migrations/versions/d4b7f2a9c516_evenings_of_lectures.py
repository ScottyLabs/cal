"""A lecture can have an evening that is listed for its exams, which is a kind of its own.

Revision ID: d4b7f2a9c516
Revises: a3d9f6b1c824

"""

from typing import Sequence, Union

from alembic import op

revision: str = "d4b7f2a9c516"
down_revision: Union[str, Sequence[str], None] = "a3d9f6b1c824"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CHECK = "events_kind_check"


def upgrade() -> None:
    op.drop_constraint(CHECK, "events", type_="check")
    op.create_check_constraint(
        CHECK, "events", "kind IN ('class', 'evening', 'exam', 'event')"
    )


def downgrade() -> None:
    op.execute("UPDATE events SET kind = 'class' WHERE kind = 'evening'")
    op.drop_constraint(CHECK, "events", type_="check")
    op.create_check_constraint(CHECK, "events", "kind IN ('class', 'exam', 'event')")
