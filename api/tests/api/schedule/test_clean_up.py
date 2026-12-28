"""What is deleted once it is of no use."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select

from app.models.models import CanceledPicture, Cancellation, Claim, Email, Plan, Update
from app.services.clean_up import clean_up

NOW = datetime.now(timezone.utc)
CANCELED = {
    "org_id": 1,
    "host": "KGB",
    "location": "",
    "is_all_day": False,
    "event_timezone": "America/New_York",
}
PLAN = {
    "location": "",
    "description": "",
    "minutes": 60,
    "day_start": 0,
    "day_end": 60,
    "event_timezone": "America/New_York",
}


def ago(days):
    return NOW - timedelta(days=days)


@pytest.mark.parametrize(
    ("days", "make"),
    [
        (90, lambda at: Email(key="k", kind="moved", subject="", text="", html="", created_at=at)),
        (90, lambda at: Update(kind="moved", ready_at=ago(200), seen_at=at)),
        (90, lambda at: Update(kind="moved", ready_at=ago(200), start_datetime=at)),
        (90, lambda at: Cancellation(**CANCELED, event_id=1, title="", start_datetime=at, end_datetime=at)),
        (30, lambda at: Plan(**PLAN, token="t", title="", first_day=at.date(), last_day=at.date())),
        (365, lambda at: Claim(note="", name="Club", status="declined", decided_at=at)),
    ],
)  # fmt: skip
def test_is_kept_so_long(db, user_factory, days, make):
    user = user_factory()
    for age, left in ((days - 2, 1), (days + 2, 0)):
        row = make(ago(age))
        row.user_id = user.id
        db.add(row)
        db.flush()
        clean_up(db)
        assert db.scalar(select(func.count()).select_from(type(row))) == left
        db.query(type(row)).delete()
        db.expunge_all()


def test_what_still_waits_is_kept(db, user_factory):
    user = user_factory()
    old = {"user_id": user.id, "created_at": ago(999)}
    db.add(Email(**old, key="k", kind="", subject="", text="", html="", next_try=NOW))
    db.add(Claim(**old, note="", name="Club"))
    soon = NOW + timedelta(days=9)
    db.add(
        Update(user_id=user.id, kind="moved", ready_at=ago(200), start_datetime=soon)
    )
    db.flush()
    clean_up(db)
    assert [db.query(kind).count() for kind in (Email, Claim, Update)] == [1, 1, 1]


def test_a_poster_goes_with_the_last_that_was_canceled(db, user_factory):
    user = user_factory()
    db.add(CanceledPicture(picture="1b3a2f-abc", jpeg=b"jpeg"))
    for days in (88, 92):
        at = {"start_datetime": ago(days), "end_datetime": ago(days)}
        kept = {**CANCELED, **at, "event_id": 1, "title": "", "picture": "1b3a2f-abc"}
        db.add(Cancellation(**kept, user_id=user.id))
    db.flush()
    clean_up(db)
    assert db.query(CanceledPicture).count() == 1
    db.query(Cancellation).update({"end_datetime": ago(92)})
    clean_up(db)
    assert db.query(CanceledPicture).count() == 0
