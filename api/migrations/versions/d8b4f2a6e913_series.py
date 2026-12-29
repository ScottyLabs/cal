"""How long before each date the sign-ups close, four indexes, and every table closed to the public address of the database.

Revision ID: d8b4f2a6e913
Revises: d4b7f2a9c516

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "d8b4f2a6e913"
down_revision: Union[str, Sequence[str], None] = "d4b7f2a9c516"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# What is found by these when an event is shown, saved or deleted.
INDEXES = (
    ("user_saved_events", "event_id"),
    ("recurrence_exdates", "rrule_id"),
    ("recurrence_rdates", "rrule_id"),
    ("event_overrides", "rrule_id"),
)


def upgrade() -> None:
    op.add_column("events", sa.Column("signup_minutes", sa.Integer()))
    # On the clock of the event, which can have changed in between.
    op.execute(
        """
        UPDATE events
        SET signup_minutes = extract(epoch FROM
            (start_datetime AT TIME ZONE event_timezone)
            - (signup_closes AT TIME ZONE event_timezone)
        ) / 60
        WHERE signup_closes IS NOT NULL
        """
    )
    for table, column in INDEXES:
        op.create_index(f"{table}_{column}_idx", table, [column])
    # The 16 tables from before every new one got it. In production someone did it by hand, and a table that has it is left alone, because this waits for everyone who reads it.
    op.execute(
        """
        DO $$
        DECLARE name text;
        BEGIN
            FOR name IN
                SELECT relname FROM pg_class
                WHERE relkind = 'r' AND NOT relrowsecurity
                  AND relnamespace = 'public'::regnamespace
            LOOP
                EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
            END LOOP;
        END $$
        """
    )


def downgrade() -> None:
    # The tables stay closed.
    for table, column in INDEXES:
        op.drop_index(f"{table}_{column}_idx", table)
    op.drop_column("events", "signup_minutes")
