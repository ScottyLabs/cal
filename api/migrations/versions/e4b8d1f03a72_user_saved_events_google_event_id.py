"""stop requiring a unique google_event_id on user_saved_events

Revision ID: e4b8d1f03a72
Revises: c7a2e91d4b3f
Create Date: 2026-12-23 12:00:00.000000

The web client filled it with the CMUCal event id, so only one user could save
each event. Nothing reads it: Google sync is tracked in synced_events.
"""

from typing import Sequence, Union

from alembic import op

revision: str = "e4b8d1f03a72"
down_revision: Union[str, Sequence[str], None] = "c7a2e91d4b3f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint(
        "user_saved_events_google_event_id_key", "user_saved_events", type_="unique"
    )
    op.alter_column("user_saved_events", "google_event_id", nullable=True)


def downgrade() -> None:
    # Rows saved since the upgrade have no value, or one they share.
    op.execute(
        "UPDATE user_saved_events SET google_event_id = user_id || '-' || event_id"
    )
    op.alter_column("user_saved_events", "google_event_id", nullable=False)
    op.create_unique_constraint(
        "user_saved_events_google_event_id_key",
        "user_saved_events",
        ["google_event_id"],
    )
