"""Remove the stored dates of classes and final exams, which are worked out now. They are about 99 % of the table.

Only for when the code that still read them will not come back: it shows classes from here. If it is stopped, it can run again.

Revision ID: e2b8d5f1a374
Revises: e1a9c4d7b263

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e2b8d5f1a374"
down_revision: Union[str, Sequence[str], None] = "e1a9c4d7b263"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Classes in one transaction. They have about 30 dates each, and that many rows are gone in less than a second.
PORTION = 300


def upgrade() -> None:
    # What an import wrote after the last migration and before its code.
    op.execute(
        """
        UPDATE events
        SET kind = CASE source_url WHEN 'https://www.cmu.edu/hub/docs/final-exams.pdf' THEN 'exam' ELSE 'class' END
        WHERE kind = 'event' AND source_url IN (
            'https://www.cmu.edu/hub/docs/final-exams.pdf',
            'https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/completeSchedule'
        )
        """
    )
    # The rows of dates that moved stay, because only they say from where.
    portion = sa.text(
        "DELETE FROM event_occurrences WHERE event_id = ANY(:ids) AND moved_from IS NULL"
    )
    with op.get_context().autocommit_block():
        db = op.get_bind()
        ids = db.scalars(
            sa.text("SELECT id FROM events WHERE kind <> 'event' ORDER BY id")
        ).all()
        for i in range(0, len(ids), PORTION):
            db.execute(portion, {"ids": ids[i : i + PORTION]})


def downgrade() -> None:
    """The rows do not come back by themselves. The code from before writes them with its next import of a class that changed."""
