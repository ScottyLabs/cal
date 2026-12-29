from datetime import datetime, timedelta

import pytest

from app.models.models import Event, GoingDate, UserSavedEvent
from app.utils.date import DEFAULT_TZ
from scraper import calendars, tartanconnect
from scraper.tartanconnect import Feed, Post

EVENT = """BEGIN:VEVENT
SUMMARY:{title}
DTSTART:{start}
DTEND:{end}
LOCATION:{place}
DESCRIPTION:Talk to us. Zoom: https://cmu.zoom.us/j/1?pwd=2
UID:https://www.cs.cmu.edu/calendar/{number}
URL:https://www.cs.cmu.edu/calendar/?event={number}
END:VEVENT
"""


def feed(*events):
    listed = [
        EVENT.format(
            number=number,
            title=title,
            place=place,
            start=f"{day}T220000Z",
            end=last if last and "T" in last else f"{last or day}T233000Z",
        )
        for number, (title, place, day, last) in enumerate(events)
    ]
    return f"BEGIN:VCALENDAR\n{''.join(listed)}END:VCALENDAR"


FAIR = ("The Winter FAIR", "Wiegand Gymnasium", "21270127", None)


# As Computer Science lists them.
@pytest.mark.parametrize(
    ("title", "place", "last"),
    [
        ("Welcome TOYOTA", "By Invitation Only", None),
        ("Women's Datathon", "APPLICATIONS CLOSE: January 11", None),
        ("AAAS Entry Point!", "APPLICATION DEADLINE: February 12", None),
        ("Harvard WECode", "Harvard University Campus", None),
        ("The Momentum Effect", "", None),
        ("Three Minute Thesis Registration", "Online", "21270210"),
    ],
)
def test_deadlines_and_visits_are_no_events(title, place, last):
    entries = calendars.parse(feed(FAIR, (title, place, "21270112", last))).entries
    assert [entry.fields["title"] for entry in entries] == ["The Winter FAIR"]


def test_an_event_that_two_sources_have_is_one(db, agent_run, user_factory):
    """It is that of the better source, whichever is saved last. Who goes to the one goes to the other."""

    def save(*events):
        entries = calendars.parse(feed(*events))
        calendars.save("computer-science", db, agent_run(), entries)
        db.expire_all()
        return db.query(Event).order_by(Event.id).all()

    lecture = ("Perlis Lecture", "Hunt Library\\, \\, Hunt Library", "21270330", None)
    fair, talk = save(FAIR, lecture)
    assert (talk.location, talk.description) == ("Hunt Library", "Talk to us.")
    student = user_factory().id
    day = fair.start_datetime.astimezone(DEFAULT_TZ).date()
    db.add(UserSavedEvent(user_id=student, event_id=fair.id))
    db.add(GoingDate(user_id=student, event_id=fair.id, day=day, going=True))
    db.flush()

    start, title = fair.start_datetime, "Winter FAIR 2127 (Attendees)"
    post = Post("1", title, "THE FAIR", start, start, "See TartanConnect", None, [])
    club_feed = Feed([post], {post.url}, set(), start)
    tartanconnect.save(db, agent_run(), ([], club_feed))
    db.expire_all()
    club = db.query(Event).filter_by(title=title).one()

    assert db.query(Event).order_by(Event.id).all() == [talk, club]
    assert save(FAIR, lecture) == [talk, club]
    for table in (UserSavedEvent, GoingDate):
        assert db.query(table.user_id, table.event_id).all() == [(student, club.id)]


def test_a_series_that_its_source_drops_halfway_goes(db, agent_run):
    """One that is over stays."""

    def save(*events):
        entries = calendars.parse(feed(*events))
        calendars.save("computer-science", db, agent_run(), entries)
        return {title for (title,) in db.query(Event.title)}

    began = datetime.now(DEFAULT_TZ) - timedelta(days=8)
    weekly, over = (
        (
            title,
            "Gates 4401",
            f"{began:%Y%m%d}",
            f"{began:%Y%m%dT233000Z}\nRRULE:{rule}",
        )
        for title, rule in (("Tea", "FREQ=WEEKLY"), ("Talks", "FREQ=DAILY;COUNT=3"))
    )
    assert save(FAIR, weekly, over) == {FAIR[0], "Tea", "Talks"}
    assert save(FAIR) == {FAIR[0], "Talks"}
