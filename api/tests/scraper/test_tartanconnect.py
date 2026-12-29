import pathlib
import re
from datetime import datetime, timedelta

import pytest

from scraper.tartanconnect import (
    audience_of,
    build,
    parse_feed,
    parse_location,
    topics_of,
)
from scraper.text import is_event, tidy_title

# Real events, saved Dec 27 2026: Origami Club posted the same meeting twice, and one is only a hold.
FEED = (pathlib.Path(__file__).parent / "fixtures" / "tartanconnect.ics").read_text()


@pytest.fixture(scope="module")
def feed():
    return parse_feed(FEED)


def test_what_an_event_says(feed):
    posts = {post.id: post for post in feed.posts}
    sing = posts["1937590"]

    # A stored event is found by this link.
    assert sing.url == "https://tartanconnect.cmu.edu/rsvp_boot?id=1937590"
    assert (sing.title, sing.group) == ("Greek Sing Fall 2026", "Greek Sing")
    assert sing.start.isoformat() == "2026-10-24T17:00:00-04:00"
    assert sing.end.isoformat() == "2026-10-24T20:30:00-04:00"
    assert sing.location == "Cohon University Center Wiegand Gymnasium"
    assert sing.tags == ["Entertainment", "Competition", "Music", "Will be recorded"]
    assert sing.description.endswith("a variety of free programs and services.")
    # It has the link of an online meeting.
    gathering = posts["1936397"].description
    assert "Connect with us" in gathering and "tinyurl" not in gathering
    # Wellness is the kind of the event and a tag of it.
    assert posts["1936397"].tags.count("Wellness") == 1
    assert feed.made_at.isoformat() == "2026-12-23T14:11:11+00:00"


def test_a_tag_can_have_commas(feed):
    [tags] = [post.tags for post in feed.posts if "Diversity" in str(post.tags)]
    assert "Diversity, Equity, Inclusion & Belonging" in tags


@pytest.mark.parametrize(
    ("title", "hours", "expected"),
    [
        ("HOLD for MCC Workshop", 1, False),
        ("Rutgers Bhangra Roster + AP Fees", 5, False),
        ("Investment Competition - Registration Deadline", 0, False),
        ("[ABA] 2026-2027 MERCH", 15, False),
        ("Winter FAIR 2027 (Student Organization Registration)", 176, False),
        ("Pink Party T-Shirts: Claim Yours", 196, False),
        # An evening, not a sale of many days.
        ("Scotty Saturday 2026 (Attendee Registration)", 5, True),
        ("Household Bake Sale", 3, True),
        ("Winter Welcome 2027", 300, True),
    ],
)
def test_fees_sales_and_deadlines_are_no_events(title, hours, expected):
    start = datetime(2027, 1, 11)
    assert is_event(title, start, start + timedelta(hours=hours)) == expected


def test_a_hold_is_no_event_but_still_listed(feed):
    hold = "https://tartanconnect.cmu.edu/rsvp_boot?id=1938454"
    assert hold in feed.urls
    assert hold not in {post.url for post in feed.posts}


@pytest.mark.parametrize(
    ("listed", "place"),
    [
        (" Sign in to download the location", "See TartanConnect"),
        ("Online Event", "Virtual"),
        (
            "DH 1211, 5000 Forbes Avenue, Carnegie Mellon University, Pittsburgh, PA 15213, United States",
            "DH 1211",
        ),
        (
            "Simmons B (Tepper Quad), 4765 Forbes Ave, , Pittsburgh, PA 15213, United States",
            "Simmons B (Tepper Quad)",
        ),
        (
            "5000 Forbes Avenue, Carnegie Mellon University, Pittsburgh, PA 15213, United States",
            "TBD",
        ),
        # Off campus the address is needed.
        (
            "Velum Fermentation, 2120 Jane St, Pittsburgh, PA 15203, United States",
            "Velum Fermentation, 2120 Jane St, Pittsburgh, PA 15203",
        ),
    ],
)
def test_locations(listed, place):
    assert parse_location(listed) == place


@pytest.mark.parametrize(
    "listed, title",
    [
        ("CONFIRMED MCC Workshop", "MCC Workshop"),
        ("Confirmed: Dinner", "Dinner"),
        ("Confirmed", "Confirmed"),
        ("Unconfirmed Sounds", "Unconfirmed Sounds"),
    ],
)
def test_a_title_has_no_notes_of_the_office(listed, title):
    assert tidy_title(listed) == title


def test_an_event_posted_twice_is_one(feed):
    org_ids = {post.group: 1 for post in feed.posts}
    listings = build(feed.posts, org_ids, {1: 100}, {1: None})
    links = [listing.fields["source_url"] for listing in listings]

    assert len(links) == len(feed.posts) - 1
    assert "https://tartanconnect.cmu.edu/rsvp_boot?id=1937729" in links


@pytest.mark.parametrize(
    ("tags", "audience", "topics"),
    [
        (
            [
                "Fitness",
                "Open to Non-Members",
                "All Students (Undergraduate and Graduate)",
            ],
            "Open to all students. No membership required.",
            ["Fitness"],
        ),
        (["Social", "Open to Non-Members"], "Open to everyone.", ["Social"]),
        (["Club Members Only", "Graduate Students"], "Members only.", []),
        (
            [
                "Undergraduate Students",
                "Diversity, Equity, Inclusion & Belonging",
                "Sports / Recreation",
                "Will not be recorded",
            ],
            "For undergraduates.",
            ["Diversity and inclusion", "Sports and Recreation"],
        ),
        (["Undergraduate Students", "Graduate Students"], "For all students.", []),
        ([], None, []),
    ],
)
def test_who_can_come_and_the_topics(tags, audience, topics):
    assert (audience_of(tags), topics_of(tags)) == (audience, topics)


@pytest.mark.parametrize(
    ("tag", "of_club", "counts"),
    [
        ("Sports & Recreation", ["Social", "Booth"], False),
        ("Sports & Recreation", ["Social", "Martial Arts"], True),
        ("Performance", ["Professional"], False),
        ("Performance", ["Dance-focused"], True),
        # An office, a club without tags, and what is not ticked for anything.
        ("Art", None, True),
        ("Art", [], True),
        ("Fitness", ["General Interest"], True),
    ],
)
def test_a_club_has_to_be_what_it_ticks(tag, of_club, counts):
    assert bool(topics_of([tag], of_club)) is counts


@pytest.mark.parametrize("without", ["DTEND", "CATEGORIES", "SUMMARY"])
def test_one_odd_event_does_not_stop_the_others(feed, without):
    first = re.split(r"(?=BEGIN:VEVENT)", FEED)[1]
    odd = re.sub(rf"(?m)^{without}[:;].*\n(?:[ \t].*\n)*", "", first)
    assert odd != first
    read = parse_feed(FEED.replace(first, odd))
    assert len(read.odd) == 1 and read.odd <= read.urls == feed.urls
    # More of them mean that the feed has changed.
    with pytest.raises(RuntimeError, match="Could not read"):
        parse_feed(re.sub(rf"(?m)^{without}[:;].*\n(?:[ \t].*\n)*", "", FEED))


def test_an_empty_feed_is_refused():
    with pytest.raises(RuntimeError, match="no events"):
        parse_feed("BEGIN:VCALENDAR\nEND:VCALENDAR")
