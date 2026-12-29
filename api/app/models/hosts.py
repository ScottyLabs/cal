"""Who holds an event: the host it belongs to, and a second one that has agreed. Everything that shows or finds events by their host asks here. Who may change them is in utils/auth.py."""

from sqlalchemy import and_, exists, or_, select, union_all
from sqlalchemy.orm import aliased

from app.models.models import Admin, Event, EventHost, Organization, User

# In a query that went through with_second().
Second = aliased(Organization, name="second")
SECOND = (
    Second.id.label("second_id"),
    Second.name.label("second_name"),
    Second.logo_url.label("second_logo"),
)


def with_second(query):
    """Adds the second host of each event, if there is one, to a query of events."""
    agreed = and_(EventHost.event_id == Event.id, EventHost.agreed)
    return query.outerjoin(EventHost, agreed).outerjoin(
        Second, Second.id == EventHost.org_id
    )


def second_of(row) -> dict | None:
    """From a row with SECOND."""
    if not row.second_id:
        return None
    return {"id": row.second_id, "name": row.second_name, "logo": row.second_logo}


def one_is(*types: str):
    """Whether one of the hosts is of these types, in a query with the Organization of the event and with_second()."""
    return or_(Organization.type.in_(types), Second.type.in_(types))


# Each event once for each of its hosts.
HELD = union_all(
    select(Event.id.label("event_id"), Event.org_id),
    select(EventHost.event_id, EventHost.org_id).where(EventHost.agreed),
).subquery("held")


def held_by(org_ids, event_id=Event.id):
    """Whether one of these hosts, a list or a query of ids, holds the event with this id."""
    return event_id.in_(select(HELD.c.event_id).where(HELD.c.org_id.in_(org_ids)))


def hosts_of(event: Event) -> list[Organization]:
    second = event.second
    agreed = [second.org] if second and second.agreed and second.org else []
    return [event.org, *agreed]


def other_host(event: Event, org_id: int) -> dict | None:
    """The one that holds the event with this one."""
    return next(
        (
            {"id": host.id, "name": host.name, "logo": host.logo_url}
            for host in hosts_of(event)
            if host.id != org_id
        ),
        None,
    )


def is_asked(user: User, is_site_admin: bool):
    """Whether this person can agree that the second host of an event holds it, in a query with an EventHost."""
    runs = exists().where(
        Admin.org_id == EventHost.org_id,
        Admin.user_id == user.id,
        Admin.category_id.is_(None),
    )
    can_answer = [runs, EventHost.andrew_id == (user.andrew_id or "")]
    if is_site_admin:
        nobody = ~exists().where(Admin.org_id == EventHost.org_id)
        can_answer.append(and_(EventHost.org_id.isnot(None), nobody))
    return and_(~EventHost.agreed, or_(*can_answer))


def host_names(event: Event) -> str:
    return " and ".join(host.name for host in hosts_of(event))
