"""The second host of an event: asking one, and its answer."""

import re
from datetime import datetime, timezone

from flask import Blueprint, abort, g, jsonify
from sqlalchemy import and_, exists, or_, select

from app.api.events import find_edited
from app.api.organizations import find_org
from app.api.request import body
from app.models.goes_on import family
from app.models.going import day_of, go_as_host
from app.models.limits import count_action
from app.models.models import (
    Admin,
    Event,
    EventHost,
    EventOccurrence,
)
from app.models.organization import own_host
from app.models.user import name_of
from app.services.updates import (
    lines_move,
    tell_answered,
    tell_host_asked,
    tell_new_host,
)
from app.utils.auth import (
    can_answer_for,
    can_edit_category,
    can_edit_event,
    can_open,
    is_site_admin,
    me,
    org_admin_record,
)

hosts_bp = Blueprint("hosts", __name__)


def _asked(db, event_id: int) -> EventHost:
    """Whom the body names: {"org_id"}, or {"andrew_id"} for a person. Whether they have an account is not said."""
    data = body()
    org_id, andrew_id = data.get("org_id"), data.get("andrew_id")
    if type(org_id) is int:
        if find_org(db, org_id).type == "PERSON":
            abort(400, "A person is asked by their Andrew ID")
        return EventHost(event_id=event_id, org_id=org_id, andrew_id=None)
    if not isinstance(andrew_id, str) or not re.fullmatch(
        r"[A-Za-z0-9]{2,20}", andrew_id
    ):
        abort(400, "org_id or andrew_id must say who")
    return EventHost(event_id=event_id, org_id=None, andrew_id=andrew_id.lower())


def _agree(db, second: EventHost) -> None:
    if second.andrew_id:
        host = own_host(db, me())
        # It can be from when we did not know their name.
        host.person_name = name_of(me())
        second.org_id = host.id
    second.agreed = True


@hosts_bp.put("/events/<int:event_id>/host")
def ask_host(event_id: int):
    """Asks a second host, in place of any other. It holds the event once it agrees, or at once if the caller can answer for it."""
    db = g.db
    event = find_edited(db, event_id, lock=True)
    # Only the first host chooses whom it holds an event with.
    if not can_edit_category(db, event.org_id, event.category_id):
        abort(403)
    asked = _asked(db, event_id)
    second = event.second
    if second and (second.andrew_id or second.org_id) == (
        asked.andrew_id or asked.org_id
    ):
        return "", 204
    asked.agreed = False
    with lines_move(db, Event.id == event_id, me()):
        if can_answer_for(db, asked):
            _agree(db, asked)
            tell_new_host(db, event, asked, me())
        else:
            count_action(db, "host")
            tell_host_asked(db, event, asked, me())
        if asked.org_id == event.org_id:
            abort(409, "This is the host of the event already")
        db.merge(asked)
    db.commit()
    return "", 204


def _find_second(db, event_id: int) -> EventHost:
    # Locked as in ask_host().
    event = db.get(Event, event_id, with_for_update=True)
    second = event and event.second
    if not second or not can_open(db, event, None):
        abort(404, "Nobody was asked to host this event")
    return second


def _and_later(db, second: EventHost) -> list[EventHost]:
    """The same host of each series that goes on with the event: one answer is for all of them."""
    hosts = [event.second for event in family(db, second.event)]
    who = second.org_id, second.andrew_id
    return [host for host in hosts if host and (host.org_id, host.andrew_id) == who]


@hosts_bp.post("/events/<int:event_id>/host")
def agree(event_id: int):
    db = g.db
    second = _find_second(db, event_id)
    if not can_answer_for(db, second):
        abort(403)
    hosts = _and_later(db, second)
    with lines_move(db, Event.id.in_([each.event_id for each in hosts]), me()):
        for each in hosts:
            _agree(db, each)
            # Whoever accepts for a club is there. For themselves they are anyway.
            if not each.andrew_id and org_admin_record(db, each.org_id):
                go_as_host(db, me().id, each.event)
        if second.org_id == second.event.org_id:
            abort(409, "This is the host of the event already")
        for each in hosts:
            tell_new_host(db, each.event, each, me())
    tell_answered(db, hosts, "yes", me())
    db.commit()
    return "", 204


@hosts_bp.delete("/events/<int:event_id>/host")
def leave(event_id: int):
    """Says no, stops hosting, or takes the second host off. Either of the two can."""
    db = g.db
    second = _find_second(db, event_id)
    if not can_answer_for(db, second) and not can_edit_event(db, second.event):
        abort(403)
    hosts = _and_later(db, second)
    if can_answer_for(db, second):
        tell_answered(db, hosts, "left" if second.agreed else "no", me())
    with lines_move(db, Event.id.in_([each.event_id for each in hosts]), me()):
        for each in hosts:
            db.delete(each)
    db.commit()
    return "", 204


@hosts_bp.get("/me/host-requests")
def get_host_requests():
    """The events that the caller can agree to host, soonest first. Site admins answer for clubs and courses that nobody runs yet."""
    db = g.db
    runs = exists().where(
        Admin.org_id == EventHost.org_id,
        Admin.user_id == me().id,
        Admin.category_id.is_(None),
    )
    mine = or_(runs, EventHost.andrew_id == (me().andrew_id or ""))
    nobody = and_(
        EventHost.org_id.isnot(None),
        ~exists().where(Admin.org_id == EventHost.org_id),
    )
    dates = db.scalars(
        select(EventOccurrence)
        .join(EventHost, EventHost.event_id == EventOccurrence.event_id)
        .where(
            ~EventHost.agreed,
            or_(mine, nobody) if is_site_admin() else mine,
            EventOccurrence.over_at > datetime.now(timezone.utc),
        )
        .distinct(EventOccurrence.event_id)
        .order_by(EventOccurrence.event_id, EventOccurrence.start_datetime)
    )
    return jsonify(
        [
            {
                "event_id": date.event_id,
                "key": date.event.key,
                "day": day_of(
                    date.start_datetime, date.event.event_timezone
                ).isoformat(),
                "title": date.title,
                "host": date.event.org.name,
                "org_id": date.event.second.org_id,
                "asked": date.event.second.org and date.event.second.org.name,
                "is_you": date.event.second.andrew_id is not None,
            }
            for date in sorted(dates, key=lambda date: date.start_datetime)
        ]
    )
