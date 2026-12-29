"""How every source is read: politely, and so that no page is asked for twice when a run is killed."""

import hashlib
import re
import threading
import time
from collections.abc import Generator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

import requests
from requests.adapters import HTTPAdapter
from requests.utils import get_encoding_from_headers
from sqlalchemy import delete, select, true, update
from sqlalchemy.orm import Session
from urllib3.util import Retry

from app.models.models import ScrapePage
from app.services.db import get_session

# Seconds between two requests to one site, from the end of the first.
PAUSE = 1
# What robots.txt asks for.
PAUSES = {"www.qatar.cmu.edu": 10}
# Seconds that one job may ask for. What it has by then is kept.
LIMIT = 20 * 60
# Halves of a list that were read further apart may not fit together.
FRESH = timedelta(hours=6)
# So often all is saved again, also without a change on the site, because the semester and our own data move on.
IN_FULL = timedelta(weeks=1)
# Other code can make something else of the same page.
_API = Path(__file__).parents[1]
CODE = hashlib.sha256(
    b"".join(
        path.read_bytes()
        for folder in ("scraper", "app/services")
        for path in sorted((_API / folder).rglob("*.py"))
    )
).hexdigest()
# What some pages say about when they were made: the Schedule of Classes, iCal feeds and events.cmu.edu.
_MADE_AT = re.compile(rb'Run Date: [\w-]+|\bDTSTAMP:\w+|"response_time":[\d.]+')

session = requests.Session()
session.headers["User-Agent"] = "cmucal-scraper/1.0 (+https://cmucal.com)"
session.mount(
    "https://",
    HTTPAdapter(
        max_retries=Retry(
            total=3,
            backoff_factor=2,
            status_forcelist=(502, 503, 504),
            # It can say an hour. The job tries again by itself.
            respect_retry_after_header=False,
        )
    ),
)


class Unchanged(Exception):
    """All that a job reads is as it was when it was last saved."""


class OutOfTime(requests.RequestException):
    pass


class Site:
    def __init__(self):
        self.lock = threading.Lock()
        self.free_at = 0.0


_sites: dict[str, Site] = {}


def fetch(url: str, **kwargs) -> requests.Response:
    """The page at this address, with the `params` and `headers` of requests. Within a job it is kept, see Visit."""
    visit = _visit.get()
    return visit.fetch(url, **kwargs) if visit else _ask(url, **kwargs)


def once(url: str) -> requests.Response:
    """A file that is saved right away, so there is no need to keep it."""
    if visit := _visit.get():
        visit.check_time()
    return _ask(url)


def _ask(url: str, **kwargs) -> requests.Response:
    host = urlsplit(url).netloc
    site = _sites.setdefault(host, Site())
    with site.lock:
        time.sleep(max(0, site.free_at - time.monotonic()))
        try:
            response = session.get(url, timeout=(10, 120), **kwargs)
        finally:
            site.free_at = time.monotonic() + PAUSES.get(host, PAUSE)
    response.raise_for_status()
    return response


class Visit:
    """The pages that one run of a job reads. Those that this run already read before it was killed come from the database."""

    def __init__(self, job: str, since: datetime, may_skip: bool):
        now = datetime.now(timezone.utc)
        self.job = job
        self.since = max(since, now - FRESH)
        self.stop_at = time.monotonic() + LIMIT
        self.asked: set[str] = set()
        with get_session() as db:
            pages = db.execute(
                select(ScrapePage.address, ScrapePage.saved_at, ScrapePage.saved_with)
                .where(ScrapePage.job == job)
                .order_by(ScrapePage.address)
            ).all()
        self.left = {page.address for page in pages}
        self.is_same = may_skip and all(
            page.saved_with == CODE and page.saved_at > now - IN_FULL for page in pages
        )

    def fetch(self, url: str, **kwargs) -> requests.Response:
        params = kwargs.get("params")
        address = requests.Request("GET", url, params=params).prepare().url or url
        with get_session() as db:
            page = db.get(ScrapePage, (self.job, address))
        if not page or not page.read_at or page.read_at < self.since:
            page = self._read(page, address, url, **kwargs)
        self.asked.add(address)
        self.left.discard(address)
        self.is_same = self.is_same and page.saved_at is not None
        if self.is_same and not self.left:
            raise Unchanged
        return _response(page)

    def check_time(self) -> None:
        if time.monotonic() > self.stop_at:
            raise OutOfTime(f"{self.job} took longer than {LIMIT // 60} minutes")

    def _read(
        self, page: ScrapePage | None, address: str, url: str, **kwargs
    ) -> ScrapePage:
        self.check_time()
        headers = {
            "If-None-Match": page and page.etag,
            "If-Modified-Since": page and page.last_modified,
            **(kwargs.pop("headers", None) or {}),
        }
        answer = _ask(url, headers=headers, **kwargs)
        if page and answer.status_code == requests.codes.not_modified:
            pass
        elif page and _MADE_AT.sub(b"", page.body) == _MADE_AT.sub(b"", answer.content):
            page.etag = answer.headers.get("ETag")
            page.last_modified = answer.headers.get("Last-Modified")
        else:
            page = ScrapePage(
                job=self.job,
                address=address,
                body=answer.content,
                content_type=answer.headers.get("Content-Type"),
                etag=answer.headers.get("ETag"),
                last_modified=answer.headers.get("Last-Modified"),
                saved_at=None,
                saved_with=None,
            )
        page.read_at = datetime.now(timezone.utc)
        with get_session() as db:
            db.merge(page)
            db.commit()
        return page

    def saved(self, db: Session, keep: bool) -> None:
        """What was read is in the other tables now. `keep` is for a job that runs so often that the next one can find nothing new."""
        pages = ScrapePage.job == self.job
        gone = ScrapePage.address.not_in(self.asked) if keep else true()
        db.execute(delete(ScrapePage).where(pages, gone))
        db.execute(
            update(ScrapePage)
            .where(pages)
            .values(saved_at=datetime.now(timezone.utc), saved_with=CODE)
        )


def _response(page: ScrapePage) -> requests.Response:
    response = requests.Response()
    response.status_code = 200
    response.url = page.address
    response._content = page.body
    if page.content_type:
        response.headers["Content-Type"] = page.content_type
    response.encoding = get_encoding_from_headers(response.headers)
    return response


def forget(db: Session, job: str) -> None:
    """The next run asks for all pages again."""
    db.execute(update(ScrapePage).where(ScrapePage.job == job).values(read_at=None))


_visit: ContextVar[Visit | None] = ContextVar("visit", default=None)


@contextmanager
def visit(job: str, since: datetime, may_skip: bool) -> Generator[Visit]:
    """fetch() in here is for this job."""
    now = Visit(job, since, may_skip)
    token = _visit.set(now)
    try:
        yield now
    finally:
        _visit.reset(token)
