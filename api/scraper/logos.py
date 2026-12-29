"""Copies the logos that TartanConnect has of clubs and groups, so that no visitor's browser asks for them there."""

import logging
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date

import requests
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.emails.words import api_url
from app.models.models import AgentRun, Logo, Organization
from app.models.picture import copy_name, kind_of
from app.services.db import get_session
from scraper import web
from scraper.tartanconnect_groups import BASE_URL

log = logging.getLogger(__name__)

# As small as one that people upload.
MOST_BYTES = 300_000
GONE = (404, 410)


@dataclass
class Copy:
    org_id: int
    # Where it was. A logo that changes gets another address there.
    source: str
    picture: bytes


def read(_: date) -> Iterator[Copy]:
    """Those that are not here yet, one after the other. It ends with the first that is refused, until the next day."""
    its_logo = Organization.logo_url
    with get_session() as db:
        wanted = db.execute(
            select(Organization.id, its_logo)
            .where(its_logo.startswith(f"{BASE_URL}/upload/", autoescape=True))
            .order_by(Organization.id)
        ).all()
    for org_id, source in wanted:
        try:
            picture = _picture(source)
        except requests.HTTPError as error:
            log.warning("No more logos are copied today: %s", error)
            return
        if picture:
            yield Copy(org_id, source, picture)


def _picture(source: str) -> bytes | None:
    """The larger one that is next to most, or else this one."""
    for address in dict.fromkeys((source.replace("/s2_", "/s3_"), source)):
        try:
            picture = web.once(address).content
        except requests.HTTPError as error:
            if error.response is None or error.response.status_code not in GONE:
                raise
            continue
        if kind_of(picture) and len(picture) <= MOST_BYTES:
            return picture
    return None


def save(db: Session, run: AgentRun, copy: Copy) -> None:
    org = db.get(Organization, copy.org_id, with_for_update=True)
    # Someone can have uploaded another one meanwhile.
    if not org or org.logo_url != copy.source:
        return
    db.merge(Logo(org_id=org.id, jpeg=copy.picture))
    # Cloudflare keeps what ends like a picture.
    name = f"{copy_name(copy.source)}.{kind_of(copy.picture)}"
    org.logo_url = api_url(f"/logos/{org.id}/{name}")
    run.count(new=1)
