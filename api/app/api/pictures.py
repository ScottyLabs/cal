"""The posters and logos that people uploaded, and the logos that scraper/logos.py copied."""

from flask import Blueprint, Response, abort, g, jsonify
from sqlalchemy import select

from app.api.organizations import find_org
from app.api.request import for_a_while, jpeg_body
from app.emails.words import api_url
from app.models.models import (
    CanceledPicture,
    Cancellation,
    Event,
    EventPicture,
    Logo,
    Organization,
)
from app.models.picture import kind_of, new_secret
from app.utils.auth import can_manage_org, public

pictures_bp = Blueprint("pictures", __name__)


def _send(picture: bytes | None) -> Response:
    if not picture:
        abort(404, "Picture not found")
    answer = Response(picture, mimetype=f"image/{kind_of(picture)}")
    return for_a_while(answer, 365 * 24 * 3600)


@pictures_bp.get("/pictures/<int:event_id>/<picture>")
@public
def get_picture(event_id: int, picture: str):
    """Also of an event that was canceled, as long as someone still sees that it was."""
    jpeg = select(EventPicture.jpeg).join(Event, Event.id == EventPicture.event_id)
    canceled = (
        select(CanceledPicture.jpeg)
        .join(Cancellation, Cancellation.picture == CanceledPicture.picture)
        .where(Cancellation.event_id == event_id, CanceledPicture.picture == picture)
        .limit(1)
    )
    return _send(
        g.db.scalar(jpeg.where(Event.id == event_id, Event.picture == picture))
        or g.db.scalar(canceled)
    )


@pictures_bp.get("/logos/<int:org_id>/<secret>")
@public
def get_logo(org_id: int, secret: str):
    jpeg = select(Logo.jpeg).join(Organization, Organization.id == Logo.org_id)
    is_latest = Organization.logo_url.endswith(f"/{org_id}/{secret}", autoescape=True)
    return _send(g.db.scalar(jpeg.where(Organization.id == org_id, is_latest)))


@pictures_bp.put("/organizations/<int:org_id>/logo")
def put_logo(org_id: int):
    """A JPEG in the body. An import leaves it alone."""
    db = g.db
    if not can_manage_org(db, org_id):
        abort(403)
    org = find_org(db, org_id)
    if org.type in ("COURSE", "PERSON"):
        abort(400, "Only a club has a logo")
    db.merge(Logo(org_id=org_id, jpeg=jpeg_body()))
    org.logo_url = api_url(f"/logos/{org_id}/{new_secret()}")
    db.commit()
    return jsonify({"logo": org.logo_url})
