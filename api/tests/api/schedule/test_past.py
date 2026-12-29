"""What someone went to, which they can find again."""

# ruff: noqa: F401, F811

from datetime import timedelta

from sqlalchemy import update

from app.models.models import EventOccurrence

from ..conftest import ALICE, BOB
from .test_hosting import TODAY, api, go, host, hosted


def test_what_i_went_to_is_there_once_and_what_is_to_come_is_not(db, api, hosted, go):
    talk = hosted(user=BOB, title="A talk")
    chess = hosted(user=BOB, title="Chess", weekly=True)
    coming = hosted(user=BOB, title="To come")
    hosted(user=BOB, title="Not mine")
    for event_id in (talk, coming):
        go(ALICE, event_id)
    go(ALICE, chess, every=True)

    def move(event_id, days):
        by = timedelta(days=days)
        db.execute(
            update(EventOccurrence)
            .where(EventOccurrence.event_id == event_id)
            .values(
                start_datetime=EventOccurrence.start_datetime - by,
                end_datetime=EventOccurrence.end_datetime - by,
            )
        )
        db.commit()

    assert api("GET", "/calendar/past", ALICE).get_json() == []
    move(talk, 30)
    move(chess, 14)
    found = api("GET", "/calendar/past", ALICE).get_json()
    assert [(one["title"], one["going"]) for one in found] == [
        ("Chess", True),
        ("A talk", True),
    ]
    days = [(TODAY + timedelta(days=n)).isoformat() for n in (-6, -29)]
    assert [one["day"] for one in found] == days
