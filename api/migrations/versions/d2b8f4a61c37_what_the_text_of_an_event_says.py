"""Who an event is for and its topics apart from its description, the place that its text names, and since when it is missing from its source.

Revision ID: d2b8f4a61c37
Revises: d1a7c3e95b20

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "d2b8f4a61c37"
down_revision: Union[str, Sequence[str], None] = "d1a7c3e95b20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("events", sa.Column("audience", sa.Text()))
    op.add_column("events", sa.Column("topics", postgresql.ARRAY(sa.Text())))
    op.add_column("events", sa.Column("place_in_text", sa.Text()))
    op.add_column("events", sa.Column("missing_since", sa.DateTime(timezone=True)))
    # The import of TartanConnect wrote these as the description: "Open to everyone.", and on the next line "Music, Free Food".
    op.execute(
        """
        UPDATE events
        SET audience = substring(description FROM '^[^\\n]*\\.(?=\\n|$)'),
            topics = string_to_array(substring(description FROM '[^\\n]*[^\\n.]$'), ', '),
            description = NULL
        WHERE source_url LIKE 'https://tartanconnect.cmu.edu/%'
          AND cardinality(coalesce(user_edited, '{}')) = 0
          -- Of an older import, which wrote it in another way. The next one rewrites them.
          AND description NOT LIKE '%...'
        """
    )
    op.execute(
        """
        UPDATE event_occurrences AS o
        SET description = NULL
        FROM events AS e
        WHERE e.id = o.event_id AND e.source_url LIKE 'https://tartanconnect.cmu.edu/%' AND e.description IS NULL
        """
    )
    op.execute(
        """
        UPDATE events
        SET topics = ARRAY[topic]
        FROM organizations AS host
        JOIN (VALUES ('Athletics', 'Sports'), ('School of Art', 'Art'),
                     ('School of Drama', 'Performance'), ('School of Music', 'Music')
             ) AS known (name, topic) USING (name)
        WHERE host.id = org_id AND source_url LIKE 'https://events.cmu.edu/%'
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE events
        SET description = nullif(concat_ws(E'\\n', audience, array_to_string(topics, ', ')), '')
        WHERE source_url LIKE 'https://tartanconnect.cmu.edu/%' AND description IS NULL
        """
    )
    for name in ("audience", "topics", "place_in_text", "missing_since"):
        op.drop_column("events", name)
