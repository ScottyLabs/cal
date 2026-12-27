"""Concerts, plays, home games, workshops and more from https://events.cmu.edu, the calendar of the university.

Most of it is for staff, visitors and applicants, or is a holiday or an exhibition that is listed again every day, so only some hosts are read. The iCal feed does not name the host.
"""

import re
from datetime import date, datetime
from typing import NamedTuple

import bs4
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.models import AgentRun, Event, Organization
from app.services.save_events import Listing, ensure_categories, identity, sync
from app.utils.date import DEFAULT_TZ, infer_semester_from_datetime
from scraper.sasc import sasc, text_lines
from scraper.web import fetch

SITE = "https://events.cmu.edu/"
FEED_URL = (
    f"{SITE}live/json/events/paginate/1000"
    "/response_fields/location,summary,group_title,event_types,custom_event_registration_url"
)
SASC = "Student Academic Success Center"
HOSTS = {
    "Athletics": "https://athletics.cmu.edu",
    "School of Art": "https://art.cmu.edu",
    "School of Drama": "https://drama.cmu.edu",
    "School of Music": "https://music.cmu.edu",
    "Student Affairs": "https://www.cmu.edu/student-affairs",
}
# What a host keeps to its own page, like the recital of each student. For SASC that is everything.
UNLISTED = "Exclude from Main Calendar"
# "(Women's Basketball) Ithaca vs. Carnegie Mellon"
_HOME_GAME = re.compile(r"\((.+?)\) (.+) vs\. Carnegie Mellon")


class Post(NamedTuple):
    host: str
    title: str
    start: datetime
    end: datetime
    is_all_day: bool
    location: str
    description: str | None
    url: str


def read(today: date) -> list[Post]:
    # Without its number the first page can be days older than the others.
    pages = [fetch(FEED_URL, params={"page": 1}).json()]
    for page in range(2, pages[0]["meta"]["total_pages"] + 1):
        pages.append(fetch(FEED_URL, params={"page": page}).json())
    return parse(pages)


def parse(pages: list[dict]) -> list[Post]:
    events = [event for page in pages for event in page["data"]]
    total = pages[0]["meta"]["total_results"]
    if len({(event["id"], event["date_iso"]) for event in events}) != total:
        raise RuntimeError(f"The feed has {len(events)} of {total} events")
    posts = [_post(event) for event in events if _is_wanted(event)]
    if not posts:
        raise RuntimeError("There are no events of the hosts in the feed")
    return posts


def _is_wanted(event: dict) -> bool:
    host = html_text(event["group_title"])
    if event["is_canceled"]:
        return False
    return host == SASC or (
        host in HOSTS and UNLISTED not in (event["event_types"] or ())
    )


def _post(event: dict) -> Post:
    location = html_text(event["location"])
    if not location:
        location = "Virtual" if event["is_online"] else "See event page"
    description = html_text(event["summary"])
    # Left out of the feed when the event has none.
    if register := event.get("custom_event_registration_url"):
        description = f"{description}\n\nRegister: {register}".strip()
    return Post(
        host=html_text(event["group_title"]),
        title=_HOME_GAME.sub(r"\1 vs. \2", html_text(event["title"])),
        start=datetime.fromisoformat(event["date_iso"]),
        end=datetime.fromisoformat(event["date2_iso"] or event["date_iso"]),
        is_all_day=bool(event["is_all_day"]),
        location=location,
        description=description or None,
        url=event["url"],
    )


def html_text(html: str | None) -> str:
    return "\n".join(text_lines(bs4.BeautifulSoup(html or "", "html.parser")))


def save(db: Session, run: AgentRun, posts: list[Post]) -> None:
    org_ids = ensure_hosts(db, {post.host for post in posts} - {SASC})
    categories = ensure_categories(db, set(org_ids.values()), "University Events")
    org_ids[SASC] = sasc(db)
    categories |= ensure_categories(db, {org_ids[SASC]}, "SASC Workshops")
    sync(
        db,
        run,
        build(posts, org_ids, categories),
        Event.source_url.startswith(SITE),
        # The link can change with the title, the number in it stays. An event that is on several times can have one page.
        (
            lambda event: (_number(event), identity(event)),
            _number,
            identity,
        ),
    )


def _number(event: Event) -> str:
    match = re.search(r"/(\d+)", event.source_url or "")
    return match[1] if match else event.source_url or ""


def ensure_hosts(db: Session, names: set[str]) -> dict[str, int]:
    """{name: org id}"""
    orgs = db.scalars(select(Organization).where(Organization.unique_name.in_(names)))
    org_ids = {org.unique_name: org.id for org in orgs}
    for name in sorted(names - org_ids.keys()):
        org = Organization(name=name, type="GROUP", website=HOSTS[name])
        db.add(org)
        db.flush()
        org_ids[name] = org.id
    return org_ids


def build(
    posts: list[Post], org_ids: dict[str, int], categories: dict[int, int]
) -> list[Listing]:
    listings = {}
    for post in posts:
        org_id = org_ids[post.host]
        listing = Listing(
            {
                "org_id": org_id,
                "title": post.title,
                "semester": infer_semester_from_datetime(post.start),
                "start_datetime": post.start,
                "end_datetime": post.end,
                "location": post.location,
                "is_all_day": post.is_all_day,
                "event_timezone": DEFAULT_TZ.key,
                "category_id": categories[org_id],
                "description": post.description,
                "event_type": "ACADEMIC" if post.host == SASC else "CLUB",
                "source_url": post.url,
            }
        )
        listings[identity(listing.event)] = listing
    return list(listings.values())
