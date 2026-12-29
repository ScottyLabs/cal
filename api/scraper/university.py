"""Concerts, plays, home games, workshops and more from https://events.cmu.edu, the calendar of the university.

Much of it is for staff, visitors and applicants, or is a holiday or an exhibition that is listed again every day. The iCal feed does not name the host.
"""

import logging
import re
from collections import Counter
from datetime import date, datetime
from typing import NamedTuple

import bs4
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.models import AgentRun, Event, Organization
from app.services.save_events import Listing, ensure_categories, identity, sync
from app.utils.date import DEFAULT_TZ, infer_semester_from_datetime
from app.utils.text import clean, is_called_off
from scraper.rank import UNIVERSITY, rank
from scraper.sasc import sasc, text_lines
from scraper.text import read_each, tidy_place
from scraper.web import fetch

log = logging.getLogger(__name__)

FEED_URL = (
    f"{UNIVERSITY}live/json/events/paginate/1000"
    "/response_fields/location,summary,group_title,event_types,custom_event_registration_url"
)
SASC = "Student Academic Success Center"
CMU = "Carnegie Mellon University"
HOSTS = {
    "Athletics": "https://athletics.cmu.edu",
    "School of Art": "https://art.cmu.edu",
    "School of Drama": "https://drama.cmu.edu",
    "School of Music": "https://music.cmu.edu",
    "Student Affairs": "https://www.cmu.edu/student-affairs",
    CMU: "https://www.cmu.edu",
    "Carnegie Mellon Institute for Strategy & Technology": "https://www.cmu.edu/cmist",
    "Computing Services": "https://www.cmu.edu/computing",
    "Biological Sciences Department": "https://www.cmu.edu/bio",
    "English Department": "https://www.cmu.edu/dietrich/english",
    "History Department": "https://www.cmu.edu/dietrich/history",
    "Materials Science and Engineering Department": "https://www.cmu.edu/engineering/materials",
    "Mathematical Sciences Department": "https://www.cmu.edu/math",
    "Philosophy Department": "https://www.cmu.edu/dietrich/philosophy",
    "Physics Department": "https://www.cmu.edu/physics",
    "Dietrich College of Humanities and Social Sciences": "https://www.cmu.edu/dietrich",
}
# What an event is there, as our filters call it.
KINDS = {"Arts & Performance": "Arts", "Athletics & Recreation": "Sports"}
TOPICS = {
    "Athletics": "Sports",
    "School of Art": "Art",
    "School of Drama": "Performance",
    "School of Music": "Music",
}
# What a host keeps to its own page. The departments do that with every talk, and these with the recital of each student.
UNLISTED = "Exclude from Main Calendar"
WITH_UNLISTED = HOSTS.keys() - TOPICS.keys() - {"Student Affairs"}
# The calendar can say who an event is for. Some that are only for staff do not say it.
STUDENTS = {"Undergraduate Students", "Graduate Students", "General Public"}
_FOR_STAFF = re.compile(r"\b(Faculty|RPT|Staff|Teaching)\b")
# "(Women's Basketball) Ithaca vs. Carnegie Mellon"
_HOME_GAME = re.compile(r"\((.+?)\) (.+) vs\. Carnegie Mellon")


class Post(NamedTuple):
    host: str
    title: str
    start: datetime
    end: datetime
    location: str
    description: str | None
    url: str
    is_canceled: bool = False
    topics: tuple[str, ...] = ()
    signup_url: str | None = None


class Feed(NamedTuple):
    posts: list[Post]
    # The links of what could not be read.
    odd: set[str]
    # Everyone who holds something in it, wanted or not.
    hosts: set[str]


def read(today: date) -> Feed:
    # Without its number the first page can be days older than the others.
    pages = [fetch(FEED_URL, params={"page": 1}).json()]
    for page in range(2, pages[0]["meta"]["total_pages"] + 1):
        pages.append(fetch(FEED_URL, params={"page": page}).json())
    return parse(pages)


def parse(pages: list[dict]) -> Feed:
    events = [event for page in pages for event in page["data"]]
    total = pages[0]["meta"]["total_results"]
    if len({(event.get("id"), event.get("date_iso")) for event in events}) != total:
        raise RuntimeError(f"The feed has {len(events)} of {total} events")
    found, odd = read_each(events, _read, "events of the university")
    posts = [post for post in found if post]
    if not posts:
        raise RuntimeError("There are no events of the hosts in the feed")
    others = Counter(
        host
        for event in events
        if event.get("group_title") and not event["is_all_day"]
        if (host := _host(event)) not in {*HOSTS, SASC} and _is_for_students(event)
    )
    # One with much for students may belong in HOSTS.
    log.info(
        "Hosts we leave out, with their events for students: %s",
        ", ".join(f"{host} ({count})" for host, count in others.most_common()),
    )
    return Feed(
        posts,
        {str(event.get("url")) for event in odd},
        {_host(event) for event in events if event.get("group_title")},
    )


def _read(event: dict) -> Post | None:
    return _post(event) if _is_wanted(event) else None


def _host(event: dict) -> str:
    name = html_text(event["group_title"])
    return CMU if name == "Main Calendar" else name


def _is_wanted(event: dict) -> bool:
    host = _host(event)
    # All day is a holiday or an exhibition.
    if event["is_all_day"]:
        return False
    if host == SASC:
        return True
    if host not in HOSTS:
        return False
    if host not in WITH_UNLISTED and UNLISTED in (event["event_types"] or ()):
        return False
    return _is_for_students(event)


def _is_for_students(event: dict) -> bool:
    audience = event.get("event_types_audience")
    return (
        not STUDENTS.isdisjoint(audience)
        if audience
        else not _FOR_STAFF.search(html_text(event["title"]))
    )


def _post(event: dict) -> Post:
    location = html_text(event["location"])
    if not location:
        location = "Virtual" if event["is_online"] else "See event page"
    description = html_text(event["summary"])
    # Left out of the feed when the event has none.
    register = event.get("custom_event_registration_url") or ""
    host = _host(event)
    kinds = [KINDS.get(html_text(kind)) for kind in event["event_types"] or ()]
    return Post(
        host=host,
        title=_HOME_GAME.sub(r"\1 vs. \2", html_text(event["title"])),
        start=datetime.fromisoformat(event["date_iso"]),
        end=datetime.fromisoformat(event["date2_iso"] or event["date_iso"]),
        location=tidy_place(location.replace("\n", " ")),
        description=clean(description),
        url=event["url"],
        signup_url=register if register.startswith("http") else None,
        topics=(TOPICS[host],) if host in TOPICS else tuple(filter(None, kinds)),
        is_canceled=bool(event["is_canceled"])
        or is_called_off(html_text(event["title"])),
    )


def html_text(html: str | None) -> str:
    return "\n".join(text_lines(bs4.BeautifulSoup(html or "", "html.parser")))


def save(db: Session, run: AgentRun, feed: Feed) -> None:
    posts, odd, _ = feed
    names = {post.host for post in posts} - {SASC}
    org_ids = ensure_hosts(db, {name: HOSTS[name] for name in names})
    categories = ensure_categories(db, set(org_ids.values()), "University Events")
    org_ids[SASC] = sasc(db)
    categories |= ensure_categories(db, {org_ids[SASC]}, "SASC Workshops")
    away = _hosts_away(db, feed.hosts)
    odd_numbers = {_number_in(url) for url in odd}
    sync(
        db,
        run,
        build(posts, org_ids, categories),
        Event.source_url.startswith(UNIVERSITY),
        # The link can change with the title, the number in it stays. An event that is on several times can have one page.
        (
            lambda event: (_number(event), identity(event)),
            _number,
            identity,
        ),
        unsure=lambda row: row.org_id in away or _number(row) in odd_numbers,
        rank=rank(UNIVERSITY),
    )


def _hosts_away(db: Session, there: set[str]) -> set[int]:
    """The orgs of the hosts that still had something to come and are not in the feed at all, not even with something that is over for them. They have another name there now, which HOSTS has to know, and until then their events stay."""
    coming = select(Event.org_id).where(
        Event.source_url.startswith(UNIVERSITY),
        Event.start_datetime > datetime.now(DEFAULT_TZ),
    )
    names = {"SASC" if name == SASC else name for name in {*HOSTS, SASC} - there}
    away = db.scalars(
        select(Organization).where(
            Organization.unique_name.in_(names),
            Organization.id.in_(coming),
        )
    ).all()
    if away:
        log.error(
            "Not in the feed of the university any more: %s",
            ", ".join(sorted(org.name for org in away)),
        )
    return {org.id for org in away}


def _number(event: Event) -> str:
    return _number_in(event.source_url or "")


def _number_in(url: str) -> str:
    match = re.search(r"/(\d+)", url)
    return match[1] if match else url


def ensure_hosts(db: Session, websites: dict[str, str]) -> dict[str, int]:
    """{name: org id} for {name: website}"""
    orgs = db.scalars(
        select(Organization).where(Organization.unique_name.in_(websites))
    )
    org_ids = {org.unique_name: org.id for org in orgs}
    for name in sorted(websites.keys() - org_ids.keys()):
        org = Organization(name=name, type="GROUP", website=websites[name])
        db.add(org)
        db.flush()
        org_ids[name] = org.id
    return org_ids


def build(
    posts: list[Post], org_ids: dict[str, int], categories: dict[int, int]
) -> list[Listing]:
    listings = {}
    # Of two that are the same the last one is taken, and one that is on before one that is not.
    for post in sorted(posts, key=lambda post: not post.is_canceled):
        org_id = org_ids[post.host]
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
                "topics": list(post.topics),
                "source_url": post.url,
                **({"source_signup_url": post.signup_url} if post.signup_url else {}),
            },
            is_canceled=post.is_canceled,
        )
        listings[identity(listing.event)] = listing
    return list(listings.values())
