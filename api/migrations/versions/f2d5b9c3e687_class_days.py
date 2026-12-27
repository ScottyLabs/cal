"""class days

Revision ID: f2d5b9c3e687
Revises: f1c4a8e2d596

"""

from datetime import date, timedelta
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

revision: str = "f2d5b9c3e687"
down_revision: Union[str, Sequence[str], None] = "f1c4a8e2d596"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# The year in which this is written, so that nothing waits for the first run of the scraper: the first day, the end of the first mini, the start of the second, the last day, and the days off.
NOW = {
    (
        "Fall_26",
        "Pittsburgh, Pennsylvania",
    ): "08-24 10-09 10-19 12-04 | 09-07 10-12/10-18 11-25/11-29 | 11-03 | 10-09",
    (
        "Fall_26",
        "Doha, Qatar",
    ): "08-23 10-08 10-18 12-03 | 09-13/09-14 10-11/10-17 11-11/11-14 | |",
    (
        "Fall_26",
        "Kigali, Rwanda",
    ): "08-24 10-09 10-19 12-04 | 10-12/10-18 11-25/11-29 | |",
    (
        "Spring_27",
        "Pittsburgh, Pennsylvania",
    ): "01-19 03-05 03-15 04-30 | 03-08/03-14 04-15/04-18 | | 03-05",
    (
        "Spring_27",
        "Doha, Qatar",
    ): "01-10 02-25 02-28 04-22 | 02-09/02-13 03-07/03-13 04-04/04-05 | |",
    (
        "Spring_27",
        "Kigali, Rwanda",
    ): "01-18 03-05 03-08 04-30 | 02-01 03-10 03-12 03-26 03-29 04-07/04-13 | |",
}


def upgrade() -> None:
    dates = ("first_day", "early_mini_end", "late_mini_start", "last_day")
    lists = ("no_class", "no_daytime_class", "heinz_no_class")
    table = op.create_table(
        "class_days",
        sa.Column("semester", sa.Text(), primary_key=True),
        sa.Column("campus", sa.Text(), primary_key=True),
        *(sa.Column(name, sa.Date(), nullable=False) for name in dates),
        *(sa.Column(name, ARRAY(sa.Date()), nullable=False) for name in lists),
    )
    op.execute("ALTER TABLE class_days ENABLE ROW LEVEL SECURITY")
    rows = []
    for (semester, campus), text in NOW.items():
        first, *others = (_days(semester, part) for part in text.split("|"))
        named = {**dict(zip(dates, first)), **dict(zip(lists, others))}
        rows.append({"semester": semester, "campus": campus, **named})
    op.bulk_insert(table, rows)


def _days(semester: str, text: str) -> list[date]:
    days = []
    for part in text.split():
        first, _, last = part.partition("/")
        first, last = (
            date.fromisoformat(f"20{semester[-2:]}-{day}")
            for day in (first, last or first)
        )
        days += [first + timedelta(n) for n in range((last - first).days + 1)]
    return days


def downgrade() -> None:
    op.drop_table("class_days")
