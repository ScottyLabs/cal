"""What changed for a person, which the app shows and an email can deliver.

Revision ID: f1c4a8e2d596
Revises: e1a9c4d7b263

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "f1c4a8e2d596"
down_revision: Union[str, Sequence[str], None] = "e1a9c4d7b263"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

REFERS_TO = {"user_id": "users", "org_id": "organizations", "claim_id": "claims"}

# Until now a number beside "Account" said that someone waits for an answer.
OPEN_REQUESTS = """
INSERT INTO updates (kind, user_id, event_id, org_id, claim_id)
SELECT 'claim', admins.user_id, NULL, claims.org_id, claims.id
FROM claims JOIN admins ON admins.org_id = claims.org_id
WHERE claims.status = 'pending' AND admins.role = 'admin'
  AND admins.category_id IS NULL AND admins.user_id <> claims.user_id
UNION ALL
SELECT 'host', admins.user_id, event_hosts.event_id, event_hosts.org_id, NULL
FROM event_hosts JOIN admins ON admins.org_id = event_hosts.org_id
WHERE NOT event_hosts.agreed AND admins.role IN ('admin', 'manager')
  AND admins.category_id IS NULL
"""


def _at(name: str, **more) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), **more)


def upgrade() -> None:
    op.create_table(
        "updates",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("event_id", sa.BigInteger()),
        _at("start_datetime"),
        sa.Column("org_id", sa.BigInteger()),
        sa.Column("claim_id", sa.BigInteger()),
        sa.Column("facts", JSONB(), nullable=False, server_default="{}"),
        _at("ready_at", nullable=False, server_default=sa.text("now()")),
        _at("seen_at"),
        sa.Column("by_email", sa.Boolean(), nullable=False, server_default=sa.false()),
        _at("emailed_at"),
        *(
            sa.ForeignKeyConstraint(
                [column],
                [f"{table}.id"],
                name=f"updates_{column}_fkey",
                ondelete="CASCADE",
            )
            for column, table in REFERS_TO.items()
        ),
    )
    for column in (*REFERS_TO, "event_id"):
        op.create_index(f"updates_{column}_idx", "updates", [column])
    op.create_index(
        "updates_to_mail_idx",
        "updates",
        ["ready_at"],
        postgresql_where=sa.text("by_email AND emailed_at IS NULL AND seen_at IS NULL"),
    )
    # As for every other table: only the API reads it, not the address that Supabase opens to everyone.
    op.execute("ALTER TABLE updates ENABLE ROW LEVEL SECURITY")
    op.execute(OPEN_REQUESTS)


def downgrade() -> None:
    op.drop_table("updates")
