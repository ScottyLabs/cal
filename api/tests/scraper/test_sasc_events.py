import json
import pathlib

import pytest

from scraper.sasc_events import build, parse

FIXTURES = pathlib.Path(__file__).parent / "fixtures"


def load_feed():
    # Real events from the SASC feed, saved Dec 23 2026: two past, two upcoming.
    return json.loads((FIXTURES / "sasc_events.json").read_text())


def test_the_events():
    events = [listing.fields for listing in build(parse(load_feed()), 1, 2)]
    disclosure, info_session, thrive, thrive_again = events

    assert disclosure["title"] == (
        "Dismantling Internalized Ableism & The Art of Strategic Disclosure"
    )
    assert disclosure["location"] == "Posner Hall"
    assert disclosure["semester"] == "Fall_26"
    assert info_session["location"] == "Virtual"

    assert thrive["title"] == thrive_again["title"]
    assert thrive["start_datetime"].isoformat() == "2027-01-25T17:00:00-05:00"
    assert thrive["end_datetime"].isoformat() == "2027-01-25T18:00:00-05:00"
    assert thrive["semester"] == "Spring_27"
    assert thrive["event_type"] == "ACADEMIC"
    assert thrive["is_all_day"] is False
    assert thrive["location"] == "See event page"
    assert thrive["source_url"] == (
        "https://events.cmu.edu/student-success/event/37729-thrive-authoring-your-plan-to-success"
    )
    lines = thrive["description"].split("\n")
    assert lines[0] == "The audience of this workshop is #undergraduate-students."
    assert "- Peer Tutoring" in lines
    assert lines[-1] == "Register: https://forms.gle/qbVqUy9zMdJaefhB8"


def test_canceled_events_are_left_out():
    feed = load_feed()
    feed["data"][0]["is_canceled"] = 1
    assert len(parse(feed)) == len(feed["data"]) - 1


def test_incomplete_feed_is_refused():
    feed = load_feed()
    feed["data"].pop()
    with pytest.raises(RuntimeError, match="3 of 4"):
        parse(feed)


def test_an_unknown_group_is_not_an_empty_one():
    with pytest.raises(RuntimeError, match="no events"):
        parse({"data": [], "meta": {"total_results": 0}})
