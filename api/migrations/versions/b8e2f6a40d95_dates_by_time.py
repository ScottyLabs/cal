"""dates by time

Revision ID: b8e2f6a40d95
Revises: a9d3e5b17c42

"""

from typing import Sequence, Union

from alembic import op

revision: str = "b8e2f6a40d95"
down_revision: Union[str, Sequence[str], None] = "a9d3e5b17c42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The site keeps working while it is built, which cannot be in a transaction.
    with op.get_context().autocommit_block():
        # One that was interrupted is left behind, and not used.
        op.execute("DROP INDEX CONCURRENTLY IF EXISTS event_occurrences_during_idx")
        op.execute(
            "CREATE INDEX CONCURRENTLY event_occurrences_during_idx "
            "ON event_occurrences USING gist "
            "(tstzrange(start_datetime, greatest(start_datetime, end_datetime), '[]'))"
        )
        # Until then the database does not know when the index helps.
        op.execute("ANALYZE event_occurrences")


def downgrade() -> None:
    op.drop_index("event_occurrences_during_idx", table_name="event_occurrences")
