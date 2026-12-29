"""What changed for people, as it is now. An Update only has what someone knew before, so what was taken back, answered or is over says nothing any more."""

from datetime import datetime, timedelta, timezone
from typing import Any, NamedTuple

from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.orm import Session, aliased, joinedload

from app.models.claim import managed_org_ids
from app.models.event_page import host_to_dict
from app.models.going import day_of
from app.models.hosts import is_asked
from app.models.models import (
    Admin,
    Cancellation,
    Claim,
    Event,
    EventHost,
    EventOccurrence,
    Feedback,
    Organization,
    Update,
    User,
)
from app.models.user import andrew_id_of, name_of
from app.utils.auth import ORG_ROLES

# These stay until someone answers.
ASKS = ("host", "claim")

# How long after an event its hosts can write to those who were there.
WRITTEN_TO = timedelta(days=14)
# To answer a request, until site admins hear of it too.
ADMINS_HAVE = timedelta(days=14)


class News(NamedTuple):
    update: Update
    # The date it is about, unless it is canceled.
    shown: EventOccurrence | None
    canceled: Cancellation | None
    # Of a canceled event, if it is still there, or who is asked.
    org: Organization | None
    claim: Claim | None
    # Who wrote the claim.
    asker: User | None
    reader: User

    @property
    def date(self) -> EventOccurrence | Cancellation | None:
        return self.canceled or self.shown

    @property
    def host(self) -> Organization | None:
        return self.shown.event.org if self.shown else self.org


def same_place(one: str, other: str) -> bool:
    return one.split() == other.split()


def _is_true(news: News, role: str | None) -> bool:
    update, shown, claim = news.update, news.shown, news.claim
    if update.kind == "canceled":
        return news.canceled is not None
    if update.kind == "decided":
        return claim is not None
    if update.kind == "added":
        return role == update.facts["role"]
    if update.kind == "claim":
        return claim is not None and claim.status == "pending" and role == "admin"
    if not shown:
        return False
    if update.kind == "host":
        second = shown.event.second
        if not second or second.agreed or second.org_id != update.org_id:
            return False
        if second.andrew_id:
            return news.reader.andrew_id == second.andrew_id
        return role in ORG_ROLES
    if update.kind == "cohost":
        second = shown.event.second
        return bool(second and second.agreed and second.org_id == update.org_id)
    if update.kind == "moved":
        return shown.start_datetime != datetime.fromisoformat(
            update.facts["was"]
        ) or not same_place(shown.location, update.facts["was_place"])
    return True


def load_news(db: Session, *which) -> list[News]:
    """Those of `which` that are still true, in the order they happened."""
    now = datetime.now(timezone.utc)
    coming, reader = aliased(EventOccurrence), aliased(User)
    next_start = (
        select(func.min(coming.start_datetime))
        .where(coming.event_id == Update.event_id, coming.over_at > now)
        .correlate(Update)
        .scalar_subquery()
    )
    rows = db.execute(
        select(
            Update,
            EventOccurrence,
            Cancellation,
            Organization,
            Claim,
            User,
            reader,
            Admin.role,
        )
        .select_from(Update)
        .join(reader, reader.id == Update.user_id)
        .outerjoin(
            EventOccurrence,
            and_(
                EventOccurrence.event_id == Update.event_id,
                EventOccurrence.start_datetime
                == func.coalesce(Update.start_datetime, next_start),
                or_(
                    EventOccurrence.over_at > now,
                    # The slides, or when the next one is.
                    and_(
                        Update.kind == "message",
                        EventOccurrence.over_at > now - WRITTEN_TO,
                    ),
                ),
                Update.kind != "canceled",
            ),
        )
        .outerjoin(
            Cancellation,
            and_(
                Cancellation.event_id == Update.event_id,
                Cancellation.start_datetime == Update.start_datetime,
                Cancellation.user_id == Update.user_id,
                Cancellation.over_at > now,
                Update.kind == "canceled",
            ),
        )
        .outerjoin(
            Organization,
            Organization.id == func.coalesce(Update.org_id, Cancellation.org_id),
        )
        .outerjoin(Claim, Claim.id == Update.claim_id)
        .outerjoin(User, User.id == Claim.user_id)
        .outerjoin(
            Admin,
            and_(
                Admin.user_id == Update.user_id,
                Admin.org_id == Update.org_id,
                Admin.category_id.is_(None),
            ),
        )
        .options(
            joinedload(EventOccurrence.event).options(
                joinedload(Event.org),
                joinedload(Event.second).joinedload(EventHost.org),
            )
        )
        .where(*which)
        .order_by(Update.id)
    )
    found = {row.Update.id: (News(*row[:-1]), row.role) for row in rows}
    return [news for news, role in found.values() if _is_true(news, role)]


def load_open_claims(db: Session, reader: User) -> list[News]:
    """The requests that a site admin has to answer: to add a club, to run a host without an admin of its own, or one whose admins left it open for so long that they may be gone. We only know who is a site admin while they are here, so there are no Updates for them."""
    with_admin = managed_org_ids().where(Admin.role == "admin")
    rows = db.execute(
        select(Organization, Claim, User)
        .select_from(Claim)
        .join(User, User.id == Claim.user_id)
        .outerjoin(Organization, Organization.id == Claim.org_id)
        .where(
            Claim.status == "pending",
            or_(
                Claim.org_id.is_(None),
                Claim.org_id.not_in(with_admin),
                Claim.created_at < datetime.now(timezone.utc) - ADMINS_HAVE,
            ),
        )
    )
    asks = Update(kind="claim", facts={})
    return [News(asks, None, None, *row, reader) for row in rows]


class Waiting(NamedTuple):
    """How much of the list of site admins nobody has dealt with."""

    requests: int
    unsafe: int
    other: int


def count_waiting(db: Session, reader: User) -> Waiting:
    def count(model, *which):
        return select(func.count()).select_from(model).where(*which).scalar_subquery()

    is_on = exists().where(
        EventOccurrence.event_id == EventHost.event_id,
        EventOccurrence.over_at > datetime.now(timezone.utc),
    )
    # A person answers on the page of the event.
    invites = count(
        EventHost, is_asked(reader, True), is_on, EventHost.org_id.isnot(None)
    )
    is_open = Feedback.done_at.is_(None)
    return Waiting(
        *db.execute(
            select(
                count(Claim, Claim.status == "pending") + invites,
                count(Feedback, is_open, Feedback.is_unsafe),
                count(Feedback, is_open, ~Feedback.is_unsafe),
            )
        ).one()
    )


def feedback_to_dict(waiting: Waiting) -> dict[str, Any]:
    """One update for all of it, which leads to the list."""
    counts = {"unsafe": waiting.unsafe, "other": waiting.other}
    return {
        "ids": [],
        "title": "Feedback",
        "host": None,
        "date": None,
        "changes": [{"kind": "feedback", **counts}],
    }


def _change_to_dict(news: News) -> dict[str, Any]:
    update, org, claim = news.update, news.org, news.claim
    said = (
        *("was", "was_place", "later", "more", "events"),
        *("by", "held", "site", "answer", "role"),
    )
    change = {
        "kind": update.kind,
        **{name: update.facts[name] for name in said if name in update.facts},
    }
    if quote := update.facts.get("quote"):
        change["quote"] = quote[0]
        if update.kind == "message":
            change["by"] = quote[1]
    if update.kind == "host":
        # Nobody for the person themselves.
        change["asked"] = org and org.name
    if update.kind == "cohost" and org:
        change["by"] = org.name
        if isinstance(news.date, EventOccurrence) and news.date.event.questions:
            change["has_questions"] = True
    if claim and news.asker and update.kind == "claim":
        change |= {
            "claim_id": claim.id,
            "by": name_of(news.asker),
            "andrew_id": andrew_id_of(news.asker),
            "quote": claim.note,
        }
    if claim and update.kind == "decided":
        change |= {"approved": claim.status == "approved"}
    return change


def _date_to_dict(date: EventOccurrence | Cancellation) -> dict[str, Any]:
    is_canceled = isinstance(date, Cancellation)
    zone = date.event_timezone if is_canceled else date.event.event_timezone
    return {
        "event_id": date.event_id,
        "key": date.link_key if is_canceled else date.event.key,
        "day": day_of(date.start_datetime, zone).isoformat(),
        "start": date.start_datetime.isoformat(),
        "end": date.end_datetime.isoformat(),
        "all_day": date.is_all_day,
        "timezone": zone,
        "location": date.location,
    }


def news_to_dicts(news: list[News]) -> list[dict[str, Any]]:
    """One for each date of an event, soonest first, then what has no date. `ids`: what is seen with it."""
    groups: dict[tuple, list[News]] = {}
    for item in news:
        date, claim = item.date, item.claim
        about = (1, claim.id if claim else 0, item.org.id if item.org else 0)
        if date:
            about = (0, date.start_datetime, date.event_id)
        groups.setdefault(about, []).append(item)

    found = []
    for about in sorted(groups):
        items = groups[about]
        date, host, claim = items[-1].date, items[-1].host, items[-1].claim
        # Of each kind only the last, but all that a host wrote. Whoever got a spot and lost it again is on the waitlist.
        last = {
            (
                "in" if item.update.kind == "waiting" else item.update.kind,
                item.update.kind in ("message", "problem") and item.update.id,
            ): item
            for item in items
        }
        # Who hears of a time for the first time knew no other.
        if any(kind == "time" for kind, _ in last):
            last.pop(("moved", False), None)
        found.append(
            {
                "ids": [i.update.id for i in items if i.update.kind not in ASKS],
                "title": date.title
                if date
                else host.name
                if host
                else claim and claim.name,
                "host": host and host_to_dict(host),
                "date": date and _date_to_dict(date),
                "changes": [_change_to_dict(item) for item in last.values()],
            }
        )
    return found
