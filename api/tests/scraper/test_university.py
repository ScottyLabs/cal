import json
import pathlib
from datetime import date

import pytest

from app.models.models import Event, Organization
from scraper import university
from scraper.university import parse

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
GAME, OPERA, COUNCIL = 31952, 34333, 32377


@pytest.fixture
def feed():
    # Real events, saved Dec 24 2026: four of SASC, a game, an opera, and three that are not for us.
    return json.loads((FIXTURES / "university.json").read_text())


def change(feed, id, **values):
    next(event for event in feed["data"] if event["id"] == id).update(values)


def test_the_workshops(feed):
    disclosure, info_session, thrive, thrive_again = parse([feed]).posts[:4]

    assert disclosure.title == (
        "Dismantling Internalized Ableism & The Art of Strategic Disclosure"
    )
    assert disclosure.location == "Posner Hall"
    assert info_session.location == "Virtual"

    assert thrive.title == thrive_again.title
    assert thrive.start.isoformat() == "2027-01-25T17:00:00-05:00"
    assert thrive.end.isoformat() == "2027-01-25T18:00:00-05:00"
    assert thrive.location == "See event page"
    lines = thrive.description.split("\n")
    assert lines[0] == "The audience of this workshop is #undergraduate-students."
    assert "- Peer Tutoring" in lines
    assert lines[-1] == "Register: https://forms.gle/qbVqUy9zMdJaefhB8"


def test_only_what_is_for_students_is_read(feed):
    posts = parse([feed]).posts
    assert [(post.host, post.title) for post in posts[4:]] == [
        ("Athletics", "Women\u2019s Basketball vs. Ithaca"),
        ("School of Music", "Carnegie Mellon Opera: Hansel und Gretel"),
    ]


@pytest.mark.parametrize(
    ("title", "audience", "is_read"),
    [
        ("Physics Colloquium", None, True),
        ("Physics Colloquium", ["Faculty", "Graduate Students"], True),
        ("Physics Colloquium", ["Faculty", "Staff"], False),
        ("Physics Colloquium", ["Prospective Students"], False),
        ("Preparing for RPT", None, False),
    ],
)
def test_departments_are_read_without_what_is_for_staff(feed, title, audience, is_read):
    change(
        feed,
        COUNCIL,
        group_title="Physics Department",
        title=title,
        event_types=["Exclude from Main Calendar"],
        event_types_audience=audience,
    )
    hosts = {post.host for post in parse([feed]).posts}
    assert ("Physics Department" in hosts) == is_read


def test_canceled_events_are_known(feed):
    change(feed, OPERA, is_canceled=1)
    [opera] = [post for post in parse([feed]).posts if post.is_canceled]
    assert opera.url.endswith(str(OPERA)) or str(OPERA) in opera.url


def test_all_pages_are_read(mocker, feed):
    first = {**feed, "data": feed["data"][:5]}
    first["meta"] = {**feed["meta"], "total_pages": 2}
    second = {**first, "data": feed["data"][5:]}
    fetch = mocker.patch.object(university, "fetch")
    fetch.return_value.json.side_effect = [first, second]
    assert university.read(date(2026, 12, 24)) == parse([feed])
    assert fetch.call_args.kwargs == {"params": {"page": 2}}


def test_an_incomplete_feed_is_refused(feed):
    feed["data"].pop()
    with pytest.raises(RuntimeError, match="8 of 9"):
        parse([feed])


def test_a_feed_without_our_hosts_is_refused(feed):
    for event in feed["data"]:
        event["group_title"] = "Renamed"
    with pytest.raises(RuntimeError, match="no events"):
        parse([feed])


def test_events_go_to_their_host_and_keep_their_row(db, agent_run, feed):
    def save():
        university.save(db, agent_run("university"), parse([feed]))
        db.expire_all()
        return {
            event.title: (event.id, event.org.name, event.org.type)
            for event in db.query(Event).filter(Event.source_url.contains("event"))
        }

    first = save()
    opera, game = (
        first["Carnegie Mellon Opera: Hansel und Gretel"],
        first["Women\u2019s Basketball vs. Ithaca"],
    )
    assert opera[1:] == ("School of Music", "GROUP")
    assert game[1:] == ("Athletics", "GROUP")
    assert db.query(Organization).filter_by(unique_name="SASC").one().type == (
        "DEPARTMENT"
    )

    # The site changes the link of an event with its title.
    url = f"https://events.cmu.edu/music/event/{OPERA}-hansel"
    change(feed, OPERA, title="Hansel", url=url)
    second = save()
    assert second["Hansel"] == opera
    assert second["Women\u2019s Basketball vs. Ithaca"] == game
    assert len(second) == len(first)


@pytest.mark.parametrize("why", ["renamed", "odd"])
def test_a_new_name_or_an_odd_event_deletes_nothing(db, agent_run, feed, why, caplog):
    for event in feed["data"]:
        if event["id"] == OPERA:
            event["date_iso"] = event["date2_iso"] = "2127-02-02T19:00:00-05:00"
    university.save(db, agent_run("university"), parse([feed]))
    if why == "odd":
        change(feed, OPERA, location=7, title=None, summary=7)
    for event in feed["data"]:
        if why == "renamed" and event["group_title"] == "School of Music":
            event["group_title"] = "Music at CMU"
    university.save(db, agent_run("university"), parse([feed]))
    assert db.query(Event).filter(Event.source_url.contains(str(OPERA))).count() == 1
    said = "Not in the feed" if why == "renamed" else "Could not read"
    assert said in caplog.text
