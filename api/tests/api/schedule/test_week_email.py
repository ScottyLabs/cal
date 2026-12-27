"""Who gets the weekly email, and what is in it."""

# ruff: noqa: F401, F811

from datetime import datetime, time, timedelta

import pytest

from app.models.models import Email, Event, EventHost, User
from app.services import week_email
from app.services.email import send_due
from app.services.week_email import tell_about_the_week
from app.utils.date import DEFAULT_TZ

from ..conftest import ALICE
from .test_emails import folder, html_of, read, text_of
from .test_hosting import TODAY, api, at, go
from .test_suggestions import follow, held

# The next one. The week of its email starts after it.
SUNDAY = TODAY + timedelta(days=6 - TODAY.weekday())
FRIDAY = SUNDAY + timedelta(days=5)


@pytest.fixture
def sunday(db, read, monkeypatch):
    """What is sent that evening, or `weeks` later."""
    monkeypatch.setenv("EMAIL_WEEK", "on")

    def run(hour=18, weeks=0, days=0):
        week_email._told = None
        day = SUNDAY + timedelta(weeks=weeks, days=days)
        db.expire_all()
        tell_about_the_week(db, datetime.combine(day, time(hour, 5), DEFAULT_TZ))
        send_due(db)
        return read()

    return run


@pytest.fixture
def going(db, alice, held, go, api):
    """Alice, who asked for the email and has something in her week."""
    event = held("Dinner", host="Cooks", start=at(FRIDAY, 18), audience=None)
    go(ALICE, event.id)
    db.query(User).filter_by(id=alice.id).update({"email_week": True})
    db.commit()
    return event


def test_who_gets_it_and_once(db, going, held, sunday, monkeypatch):
    # Bob asked for it too, and has nothing in his week.
    db.query(User).update({"email_week": True})
    db.commit()
    assert sunday(hour=12) == sunday(days=1) == []
    [message] = sunday()
    assert message["To"] == ALICE["email"]
    assert message["List-Unsubscribe"]
    assert "6 - 7 PM, Dinner, DH 1212" in text_of(message)
    assert 'aria-label="6 - 7 PM, Dinner, DH 1212"' in html_of(message)
    assert sunday(hour=19) == []

    monkeypatch.delenv("EMAIL_WEEK")
    db.query(Email).delete()
    db.commit()
    assert sunday() == []


def test_what_is_new_from_their_clubs(db, going, held, follow, sunday):
    recent = at(SUNDAY, 9) - timedelta(days=2)
    for title, created in (
        ("New night", recent),
        ("Old night", recent - timedelta(days=7)),
    ):
        event = held(title, start=at(FRIDAY, 20), audience=None)
        db.query(Event).filter_by(id=event.id).update({"created_at": created})
    other = held("Not mine", host="Other", start=at(FRIDAY, 12), audience=None)
    both = held("Both night", host="Third", start=at(FRIDAY, 16), audience=None)
    for one in (other, both):
        db.query(Event).filter_by(id=one.id).update({"created_at": recent})
    db.add(EventHost(event_id=both.id, org_id=event.org_id, agreed=True))
    db.commit()
    follow(event.org_id)
    text = text_of(sunday()[0])
    new = text.partition("New from your clubs")[2].partition("Events when")[0]
    assert "New night" in new
    assert "Third and Chess" in new
    assert "Old night" not in new
    assert "Not mine" not in text


def test_nothing_is_suggested_twice(db, going, held, go, sunday):
    for week in range(2):
        later = timedelta(weeks=week)
        held(start=at(FRIDAY + later, 12))
        dinner = held(f"Dinner {week}", host="Cooks", start=at(FRIDAY + later, 21))
        go(ALICE, dinner.id)
    [first] = sunday()
    assert "Game night" in text_of(first).partition("Events when you're free")[2]
    [second] = sunday(weeks=1)
    assert "Game night" not in text_of(second)
