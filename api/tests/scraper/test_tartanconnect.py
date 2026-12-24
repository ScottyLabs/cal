import json
import pathlib

import pytest

from scraper import tartanconnect
from scraper.tartanconnect import build, describe, parse_events

FIXTURES = pathlib.Path(__file__).parent / "fixtures"


def load_rows():
    # Real mobile_events_list rows from Oct 3 2026, including two date separators and a club posting the same meeting twice.
    return json.loads((FIXTURES / "tartanconnect_events.json").read_text())


def by_id(posts):
    return {post.id: post for post in posts}


def test_skips_separators_and_keeps_event_fields():
    posts = by_id(parse_events(load_rows()))

    assert set(posts) == {
        "1935731",
        "1937717",
        "1937748",
        "1936397",
        "1936667",
        "1937573",
        "1937590",
    }
    greek_sing = posts["1937590"]
    assert greek_sing.title == "Greek Sing Fall 2026"
    assert greek_sing.group == "Greek Sing"
    assert greek_sing.tags == [
        "Entertainment",
        "Will be recorded",
        "Competition",
        "Music",
    ]
    assert greek_sing.url == ("https://tartanconnect.cmu.edu/rsvp_boot?id=1937590")
    assert greek_sing.location == "Cohon University Center Wiegand Gymnasium"

    # "Sports slash Recreation" in the markup.
    assert posts["1936667"].tags == ["Sports / Recreation"]
    # Wellness is both the event type and a topic tag; kept once.
    assert posts["1936397"].tags.count("Wellness") == 1


def test_times_are_eastern():
    posts = by_id(parse_events(load_rows()))

    # "5 PM - 8:30 PM" on one day.
    event = posts["1937590"]
    assert event.start.isoformat() == "2026-10-24T17:00:00-04:00"
    assert event.end.isoformat() == "2026-10-24T20:30:00-04:00"

    # Multi-day: the end has its own date.
    event = posts["1935731"]
    assert event.start.isoformat() == "2026-09-04T09:00:00-04:00"
    assert event.end.isoformat() == "2027-03-31T00:00:00-04:00"

    # Listed as 11:55 PM CDT (GMT-5), which is 12:55 AM the next day Eastern.
    event = posts["1937573"]
    assert event.start.isoformat() == "2026-10-12T00:55:00-04:00"


def test_locations():
    posts = by_id(parse_events(load_rows()))

    assert posts["1935731"].location == "See TartanConnect"
    assert posts["1936397"].location == "Virtual"
    assert posts["1936667"].location == "Wiegand Gym"


def test_rows_repeated_across_pages_are_parsed_once():
    rows = load_rows()
    assert len(parse_events(rows + rows)) == len(parse_events(rows))


def test_an_event_posted_twice_is_one():
    posts = parse_events(load_rows())
    names = {post.group_id: post.group for post in posts}
    org_ids = {group_id: n for n, group_id in enumerate(names)}
    categories = {n: 100 + n for n in org_ids.values()}
    events = [listing.fields for listing in build(posts, org_ids, categories)]

    # 1937717 and 1937748 are the same Origami Club meeting posted twice.
    assert len(events) == len(posts) - 1
    origami = [e for e in events if e["title"] == "Club Meeting"]
    assert [e["source_url"] for e in origami] == [
        "https://tartanconnect.cmu.edu/rsvp_boot?id=1937717"
    ]

    event = next(e for e in events if e["title"] == "Greek Sing Fall 2026")
    [greek_sing] = [id for id, name in names.items() if name == "Greek Sing"]
    assert event["org_id"] == org_ids[greek_sing]
    assert event["category_id"] == 100 + org_ids[greek_sing]
    assert event["event_type"] == "CLUB"
    assert event["semester"] == "Fall_26"
    assert event["event_timezone"] == "America/New_York"
    assert event["description"] == "Entertainment, Will be recorded, Competition, Music"


@pytest.mark.parametrize(
    ("tags", "text"),
    [
        (
            ["Fitness", "Open to Non-Members", "All Students ( Undergraduate and ..."],
            "Open to all students. No membership required.\nFitness",
        ),
        (["Social", "Open to Non-Members"], "Open to everyone.\nSocial"),
        (["Club Members Only", "Graduate Students"], "Members only."),
        (
            [
                "Undergraduate Students",
                "Diversity, Equity, Inclusion and B...",
                "Sports / Recreation",
            ],
            "For undergraduates.\nDiversity and inclusion, Sports and Recreation",
        ),
        (["Undergraduate Students", "Graduate Students"], "For all students."),
        ([], None),
    ],
)
def test_a_description_says_who_can_come(tags, text):
    assert describe(tags) == text


def test_pages_are_asked_for_until_one_is_empty(mocker):
    rows = load_rows()
    fetch = mocker.patch.object(tartanconnect, "fetch")
    fetch.return_value.json.side_effect = [rows[:4], rows[4:], []]

    assert tartanconnect.read_rows() == rows
    # Not by the number of rows, which has the headings of the days too.
    asked = [call.kwargs["params"]["range"] for call in fetch.call_args_list]
    assert asked == [0, tartanconnect.PAGE_SIZE, 2 * tartanconnect.PAGE_SIZE]


def test_an_empty_list_is_refused():
    with pytest.raises(RuntimeError, match="no events"):
        parse_events([])
