"""The groups on TartanConnect and their events, as someone sees them who is not signed in."""

import logging
import re
from datetime import date, datetime, timedelta, timezone
from itertools import count
from typing import Any, NamedTuple

from sqlalchemy.orm import Session

from app.models.models import AgentRun, Event, Organization
from app.services.save_events import Listing, ensure_categories, identity, sync
from app.utils.date import DEFAULT_TZ, infer_semester_from_datetime
from scraper.tartanconnect_groups import (
    BASE_URL,
    HOST_TYPES,
    group_url,
    match_orgs,
    name_key,
    parse_groups,
    save_groups,
)
from scraper.web import fetch

log = logging.getLogger(__name__)

EVENTS_URL = f"{BASE_URL}/mobile_ws/v17/mobile_events_list"
GROUPS_URL = f"{BASE_URL}/club_signup?view=all"
PAGE_SIZE = 100
# "Private Location (sign in to display)" / "(register to display)": the address is only on TartanConnect.
PRIVATE_LOCATION = "See TartanConnect"

# "Sun, Oct 11, 2026 5 PM" or "7:30 PM"; the end time may omit the date.
_DATE_TIME = re.compile(
    r"(\w{3}, \w{3} \d{1,2}, \d{4})?\s*(\d{1,2})(?::(\d{2}))? ([AP]M)"
)
_TAG = re.compile(r'aria-description="List all events filtered by ([^"]*)"')
_GMT_OFFSET = re.compile(r"GMT([+-]\d{1,2})")

NON_MEMBERS = "Open to Non-Members"
MEMBERS_ONLY = "Club Members Only"
# TartanConnect cuts long tags off with "...".
STUDENTS = {
    "All Students": "all students",
    "Undergraduate Students": "undergraduates",
    "Graduate Students": "graduate students",
}
TOPICS = {
    "Diversity, Equity, Inclusion and B...": "Diversity and inclusion",
    "Will not be recorded": None,
}


class Post(NamedTuple):
    """An event as TartanConnect lists it."""

    id: str
    url: str
    title: str
    group_id: str
    group: str
    start: datetime
    end: datetime
    location: str
    tags: list[str]


def read(today: date) -> tuple[list[dict], list[Post]]:
    return parse_groups(fetch(GROUPS_URL).content.decode()), parse_events(read_rows())


def read_rows() -> list[dict]:
    """Page through the event list until it runs out."""
    rows = []
    for start in count(0, PAGE_SIZE):
        page = fetch(
            EVENTS_URL,
            params={"range": start, "limit": PAGE_SIZE},
            headers={"X-Requested-With": "XMLHttpRequest"},
        ).json()
        if not page:
            break
        # With the headings of the days it is longer than PAGE_SIZE.
        rows += page
    return rows


# Payments and placeholders that some groups post as events.
_NO_EVENT = re.compile(
    r"^HOLD\b|\b(roster|fees?|dues|team registration)\b", re.IGNORECASE
)


def parse_events(rows: list[dict]) -> list[Post]:
    posts = {}
    for row in rows:
        if row.get("listingSeparator") == "true":  # date headings
            continue
        # The values are p0, p1, ... in the order "fields" names them.
        event: dict[str, Any] = {
            name: row.get(f"p{i}")
            for i, name in enumerate(row["fields"].split(","))
            if name
        }
        if _NO_EVENT.search(event["eventName"]):
            continue
        start, end = parse_dates(event["eventDates"], event["eventTimezone"])
        tags = _TAG.findall(event["eventTags"] or "")
        # An event added while paging shifts the pages, repeating a row.
        posts[event["eventId"]] = Post(
            id=event["eventId"],
            url=BASE_URL + event["eventUrl"],
            title=event["eventName"].strip(),
            group_id=event["clubId"],
            group=event["clubName"].strip(),
            start=start,
            end=end,
            location=parse_location(event["eventLocation"]),
            # The event type comes first and may repeat as a topic.
            tags=list(dict.fromkeys(tag.replace(" slash ", " / ") for tag in tags)),
        )
    if not posts:
        raise RuntimeError("There are no events on the list")
    return list(posts.values())


def parse_dates(dates_html: str, timezone_label: str) -> tuple[datetime, datetime]:
    """Parse eventDates into aware datetimes in America/New_York.

    Same day: "<p>Sun, Oct 11, 2026</p><p>5 PM &ndash; 7:30 PM</p>"
    Multi-day: "<p>Fri, Sep 4, 2026 9:00 AM &ndash; </p><p>Wed, Mar 31, 2027 12:00 AM</p>"
    Times are local to timezone_label, e.g. "EDT (GMT-4)" or "PDT (GMT-7)".
    """
    text = " ".join(re.sub(r"<[^>]+>", " ", dates_html).split())
    matches = _DATE_TIME.findall(text)
    if len(matches) != 2:
        raise ValueError(f"Unexpected TartanConnect eventDates: {dates_html!r}")
    (start_date, *start_time), (end_date, *end_time) = matches

    tz = DEFAULT_TZ
    offset = _GMT_OFFSET.search(timezone_label or "")
    if offset and not timezone_label.startswith(("EST", "EDT")):
        tz = timezone(timedelta(hours=int(offset.group(1))))

    def to_datetime(date, hour, minute, meridiem):
        local = datetime.strptime(
            f"{date} {hour}:{minute or '00'} {meridiem}", "%a, %b %d, %Y %I:%M %p"
        )
        return local.replace(tzinfo=tz).astimezone(DEFAULT_TZ)

    return (
        to_datetime(start_date, *start_time),
        to_datetime(end_date or start_date, *end_time),
    )


def parse_location(location: str) -> str:
    location = location.split("<div")[0].strip()
    if location.startswith("Private Location"):
        return PRIVATE_LOCATION
    if location == "-":
        return "N/A"
    if location == "Online Event":
        return "Virtual"
    return location


def describe(tags: list[str]) -> str | None:
    """Who can come, and on the next line the topics."""
    students = [
        name
        for start, name in STUDENTS.items()
        if any(tag.startswith(start) for tag in tags)
    ]
    if len(students) > 1:
        students = ["all students"]
    if MEMBERS_ONLY in tags:
        audience = "Members only."
    elif students and NON_MEMBERS in tags:
        audience = f"Open to {students[0]}. No membership required."
    elif students:
        audience = f"For {students[0]}."
    else:
        audience = "Open to everyone." if NON_MEMBERS in tags else None

    topics = [
        TOPICS.get(tag, tag.replace(" / ", " and "))
        for tag in tags
        if tag not in (NON_MEMBERS, MEMBERS_ONLY)
        and not tag.startswith(tuple(STUDENTS))
    ]
    lines = [audience, ", ".join(filter(None, topics))]
    return "\n".join(filter(None, lines)) or None


def save(db: Session, run: AgentRun, found: tuple[list[dict], list[Post]]) -> None:
    groups, posts = found
    save_groups(db, groups)
    org_ids = ensure_hosts(db, {post.group_id: post.group for post in posts})
    categories = ensure_categories(db, set(org_ids.values()), "TartanConnect")
    filed = [post for post in posts if post.group_id in org_ids]
    unfiled = {post.url for post in posts if post not in filed}
    sync(
        db,
        run,
        build(filed, org_ids, categories),
        Event.source_url.startswith(f"{BASE_URL}/"),
        # The link has the id of the event, and each date of a series has its own. A listing without a row takes that of an identical one, because clubs post events twice and then take one down.
        (
            lambda event: (event.source_url, identity(event)),
            lambda event: event.source_url,
            identity,
        ),
        unsure=lambda row: row.source_url in unfiled,
    )


def ensure_hosts(db: Session, names: dict[str, str]) -> dict[str, int]:
    """{group id: org id} for {group id: name}.

    A group that is not on the public list, and so was not imported with the others, gets an org here, or shares that of a group with the same name. One with the name of a course or a department is left out.
    """
    orgs = db.query(
        Organization.id,
        Organization.unique_name.label("name"),
        Organization.join_url,
        Organization.type,
    ).order_by(Organization.id)
    others = {org.name for org in orgs if org.type not in HOST_TYPES}
    hosts = [(org.id, org.name, org.join_url) for org in orgs if org.type in HOST_TYPES]
    org_ids = match_orgs(names, hosts)
    by_name = {name_key(name): org_id for org_id, name, _ in reversed(hosts)}
    for group_id, name in names.items():
        if group_id in org_ids:
            continue
        if name_key(name) not in by_name:
            if name in others:
                log.info("Skipped the events of %s: another org has its name", name)
                continue
            org = Organization(name=name, type="GROUP", join_url=group_url(group_id))
            db.add(org)
            db.flush()
            by_name[name_key(name)] = org.id
        org_ids[group_id] = by_name[name_key(name)]
    return org_ids


def build(
    posts: list[Post], org_ids: dict[str, int], categories: dict[int, int]
) -> list[Listing]:
    """An event for each post. Of the same event posted twice, the first post is taken."""
    listings = {}
    for post in sorted(posts, key=lambda post: int(post.id)):
        org_id = org_ids[post.group_id]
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
                "description": describe(post.tags),
                "event_type": "CLUB",
                "source_url": post.url,
            }
        )
        listings.setdefault(identity(listing.event), listing)
    return list(listings.values())
