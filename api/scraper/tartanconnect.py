"""The groups on TartanConnect and their events, as someone sees them who is not signed in.

The events come from the public calendar feed. Its robots.txt disallows /mobile_ws/ and /upload/, so nothing is read from there.
"""

import logging
import re
from datetime import date, datetime
from typing import Any, NamedTuple

from icalendar import Calendar
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models.models import AgentRun, Event, Organization
from app.services.save_events import Listing, ensure_categories, identity, sync
from app.utils.date import DEFAULT_TZ, infer_semester_from_datetime
from app.utils.text import clean, is_called_off
from scraper.rank import TARTANCONNECT, rank
from scraper.tartanconnect_groups import (
    BASE_URL,
    HOST_TYPES,
    group_url,
    name_key,
    parse_groups,
    save_groups,
)
from scraper.text import is_event, read_each, tidy_place, tidy_title
from scraper.web import fetch

log = logging.getLogger(__name__)

FEED_URL = f"{BASE_URL}/ical/tepper/ical_tepper.ics"
GROUPS_URL = f"{BASE_URL}/club_signup?view=all"
# "Sign in to download the location": it is only on TartanConnect.
PRIVATE_LOCATION = "See TartanConnect"

NON_MEMBERS = "Open to Non-Members"
MEMBERS_ONLY = "Club Members Only"
STUDENTS = {
    "All Students": "all students",
    "Undergraduate Students": "undergraduates",
    "Graduate Students": "graduate students",
}
TOPICS = {
    "Diversity, Equity, Inclusion & Belonging": "Diversity and inclusion",
    "Will not be recorded": None,
}


# Clubs tick these for anything: a satire magazine is "Sports and Recreation", an investment contest a "Performance". They count for a club that has such a tag itself.
_ARTISTIC = {
    "Performance/Artistic",
    "Music-focused",
    "Dance-focused",
    "Maker Activities",
    "Media/Publications",
}
_NEEDS_TAG = {
    "Sports and Recreation": {"Club Sports/Recreation", "Martial Arts"},
    "Art": _ARTISTIC,
    "Performance": _ARTISTIC,
}


class Post(NamedTuple):
    """An event as TartanConnect lists it."""

    id: str
    title: str
    group: str
    start: datetime
    end: datetime
    location: str
    description: str | None
    tags: list[str]
    is_canceled: bool = False

    @property
    def url(self) -> str:
        return event_url(self.id)


class Feed(NamedTuple):
    posts: list[Post]
    # The links of everything in it, also of what is no event.
    urls: set[str]
    # Those of what could not be read.
    odd: set[str]
    # It can be days old.
    made_at: datetime


def event_url(id: str) -> str:
    """Its page. A stored event is found again by this link."""
    return f"{BASE_URL}/rsvp_boot?id={id}"


def read(today: date) -> tuple[list[dict], Feed]:
    return (
        parse_groups(fetch(GROUPS_URL).content.decode()),
        parse_feed(fetch(FEED_URL).content.decode()),
    )


_ID = re.compile(r"[?&]id=(\d+)")
# What the form there has filled in already. Any other dress code was chosen.
_USUAL_DRESS = re.compile(r"^Dress Code: Casual \(jeans ok\)\s*$", re.MULTILINE)


def parse_feed(text: str) -> Feed:
    components: list[Any] = Calendar.from_ical(text).walk("VEVENT")
    if not components:
        raise RuntimeError("There are no events in the feed")
    found, odd = read_each(components, _post, "events of TartanConnect")
    # The last one of each.
    posts = {post.id: post for post in found}.values()
    odd_urls = {event_url(id) for one in odd for id in _ID.findall(str(one.get("URL")))}
    return Feed(
        [
            post
            for post in posts
            if post.is_canceled or is_event(post.title, post.start, post.end)
        ],
        {post.url for post in posts} | odd_urls,
        odd_urls,
        max(one["DTSTAMP"].dt for one in components if "DTSTAMP" in one),
    )


def _post(component: Any) -> Post:
    return Post(
        id=_ID.findall(str(component["URL"]))[0],
        title=tidy_title(str(component["SUMMARY"])),
        group=component["ORGANIZER"].params["CN"].strip(),
        start=component["DTSTART"].dt.astimezone(DEFAULT_TZ),
        end=component["DTEND"].dt.astimezone(DEFAULT_TZ),
        location=parse_location(str(component["LOCATION"])),
        # The page of the event follows, which the website links itself.
        description=clean(
            _USUAL_DRESS.sub("", str(component["DESCRIPTION"]).rpartition("---\n")[0])
        ),
        tags=parse_tags(component),
        is_canceled=str(component.get("STATUS")).upper() == "CANCELLED"
        or is_called_off(str(component["SUMMARY"])),
    )


def parse_tags(component: Any) -> list[str]:
    """The kind of event first, which can be a tag again."""
    names = {}
    for tags in component["CATEGORIES"]:
        names[tags.params["X-CG-CATEGORY"]] = ",".join(map(str, tags.cats))
    listed = [names.get("event_type", ""), names.get("event_tags", "")]
    # "Art,Diversity, Equity, Inclusion & Belonging" are two.
    return list(
        dict.fromkeys(tag for tag in re.split(r",(?! )", ",".join(listed)) if tag)
    )


_STREET = re.compile(
    r"\b\d+ [\w. ]+ (Ave|Blvd|Dr|Rd|St|Way|Avenue|Drive|Road|Street)\b"
)
# It follows most rooms. Alone, the first one is there when the group gave no place.
_ON_CAMPUS = re.compile(
    r"(^5000 |,[\s\d]*)(Forbes Ave|Frew St|Tech St|Hamerschlag Dr|Margaret Morrison St|Morewood Ave).*"
)
_CITY = re.compile(r",\s*(Pittsburgh|Pgh)\b[\s,]*(PA|Penn)?\s*(15213)?$")


def parse_location(location: str) -> str:
    location = location.strip()
    if location.startswith("Sign in to"):
        return PRIVATE_LOCATION
    if location == "Online Event":
        return "Virtual"
    location = tidy_place(_ON_CAMPUS.sub("", location))
    return (location if _STREET.search(location) else _CITY.sub("", location)) or "TBD"


def audience_of(tags: list[str]) -> str | None:
    """Who can come."""
    students = [
        name
        for start, name in STUDENTS.items()
        if any(tag.startswith(start) for tag in tags)
    ]
    if len(students) > 1:
        students = ["all students"]
    if MEMBERS_ONLY in tags:
        return "Members only."
    if students and NON_MEMBERS in tags:
        return f"Open to {students[0]}. No membership required."
    if students:
        return f"For {students[0]}."
    return "Open to everyone." if NON_MEMBERS in tags else None


def topics_of(tags: list[str], of_club: list[str] | None = None) -> list[str]:
    """What it is about. `of_club`: the tags of its host. An office has none."""
    topics = [
        TOPICS.get(tag, re.sub(r"\s*[/&]\s*", " and ", tag))
        for tag in tags
        if tag not in (NON_MEMBERS, MEMBERS_ONLY)
        and not tag.startswith(tuple(STUDENTS))
    ]
    own = set(of_club or ())
    return [
        topic
        for topic in topics
        if topic and not (own and own.isdisjoint(_NEEDS_TAG.get(topic, own)))
    ]


def save(db: Session, run: AgentRun, found: tuple[list[dict], Feed]) -> None:
    groups, feed = found
    save_groups(db, groups)
    org_ids = ensure_hosts(db, {post.group for post in feed.posts}, groups)
    categories = ensure_categories(db, set(org_ids.values()), "TartanConnect")
    filed = [post for post in feed.posts if post.group in org_ids]
    unfiled = {post.url for post in feed.posts if post not in filed}
    no_events = feed.urls - feed.odd - {post.url for post in feed.posts}
    # Another feed has to say it too before an event is gone: this one can be days old, and it left out some that were still on.
    db.execute(
        update(Event)
        .where(
            Event.source_url.startswith(TARTANCONNECT),
            Event.source_url.not_in(feed.urls),
            Event.missing_since.is_(None),
        )
        .values(missing_since=feed.made_at)
    )
    db.execute(
        update(Event)
        .where(Event.source_url.in_(feed.urls), Event.missing_since.isnot(None))
        .values(missing_since=None)
    )

    def is_unsure(row: Event) -> bool:
        return row.source_url in unfiled | feed.odd or (
            row.missing_since is not None and row.missing_since >= feed.made_at
        )

    sync(
        db,
        run,
        build(filed, org_ids, categories, tags_of(db, org_ids)),
        Event.source_url.startswith(TARTANCONNECT),
        # The link has the id of the event, and each date of a series has its own. A listing without a row takes that of an identical one, because clubs post events twice and then take one down.
        (
            lambda event: (event.source_url, identity(event)),
            lambda event: event.source_url,
            identity,
        ),
        unsure=is_unsure,
        # Also what was let in when the rules in is_event() were others.
        no_event=lambda row: (
            row.source_url in no_events
            or not is_event(row.title, row.start_datetime, row.end_datetime)
        ),
        rank=rank(TARTANCONNECT),
    )


def ensure_hosts(db: Session, names: set[str], groups: list[dict]) -> dict[str, int]:
    """{name: org id}. Of a group on the public list it is the org with its link, which can have another name here.

    One that is not on that list gets an org here. One with the name of a course or a department is left out.
    """
    orgs = db.query(
        Organization.id,
        Organization.unique_name.label("name"),
        Organization.join_url,
        Organization.type,
    ).order_by(Organization.id.desc())
    hosts = [org for org in orgs if org.type in HOST_TYPES]
    others = {org.name for org in orgs if org.type not in HOST_TYPES}
    by_url = {org.join_url: org.id for org in hosts if org.join_url}
    by_name = {name_key(org.name): org.id for org in hosts}
    urls = {name_key(group["name"]): group_url(group["id"]) for group in groups}
    org_ids = {}
    for name in sorted(names):
        key = name_key(name)
        org_id = by_url.get(urls.get(key)) or by_name.get(key)
        if not org_id:
            if name in others:
                log.info("Skipped the events of %s: another org has its name", name)
                continue
            org = Organization(name=name, type="GROUP")
            db.add(org)
            db.flush()
            org_id = by_name[key] = org.id
        org_ids[name] = org_id
    return org_ids


def tags_of(db: Session, org_ids: dict[str, int]) -> dict[int, list[str] | None]:
    rows = db.query(Organization.id, Organization.tags)
    return dict(rows.filter(Organization.id.in_(org_ids.values())).tuples())


def build(
    posts: list[Post],
    org_ids: dict[str, int],
    categories: dict[int, int],
    tags: dict[int, list[str] | None],
) -> list[Listing]:
    """An event for each post. Of the same event posted twice, the first post is taken that is not canceled."""
    listings = {}
    for post in sorted(posts, key=lambda post: (post.is_canceled, int(post.id))):
        org_id = org_ids[post.group]
        listing = Listing(
            {
                "org_id": org_id,
                "title": post.title,
                "semester": infer_semester_from_datetime(post.start),
                "start_datetime": post.start,
                "end_datetime": post.end,
                "location": post.location,
                "is_all_day": False,
                "event_timezone": DEFAULT_TZ.key,
                "category_id": categories[org_id],
                "description": post.description,
                "audience": audience_of(post.tags),
                "topics": topics_of(post.tags, tags[org_id]),
                "source_url": post.url,
            },
            is_canceled=post.is_canceled,
        )
        listings.setdefault(identity(listing.event), listing)
    return list(listings.values())
