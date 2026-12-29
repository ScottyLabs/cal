"""Who hears of what: every change is written down once for each person that it is about. models/update.py has what the app shows of it, and event_emails.py what an email says."""

import logging
from collections import Counter
from collections.abc import Collection, Generator, Iterable
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal, NamedTuple
from urllib.parse import urlsplit

from sqlalchemy import ColumnElement, delete, exists, select, tuple_
from sqlalchemy import update as update_
from sqlalchemy.orm import Session

from app.models.event_occurrence import Changes, Move
from app.models.event_page import find_date
from app.models.going import (
    EVERY_TIME,
    day_key,
    day_of,
    load_answers,
    same_title,
    stands_alone,
)
from app.models.hosts import hosts_of
from app.models.models import (
    Admin,
    Cancellation,
    Claim,
    Event,
    EventHost,
    EventOccurrence,
    GoingDate,
    Update,
    User,
    UserSavedEvent,
)
from app.models.update import same_place
from app.models.user import get_user_by_email, name_of
from app.services.email import is_on
from app.services.event_emails import forget_confirmations
from app.utils.auth import ANDREW_DOMAIN, ORG_ROLES, is_run_by_admin

log = logging.getLogger(__name__)

# So long a host can still change it again, or take it back, before anyone hears of it.
HOLD = timedelta(minutes=5)
# An import that changes more events than this has probably read something wrong.
MOST_TOLD = 5


def _add(
    db: Session,
    kind: str,
    user_ids: Iterable[int],
    hold: timedelta = timedelta(0),
    by_email: bool = True,
    **columns: Any,
) -> None:
    ready_at = datetime.now(timezone.utc) + hold
    db.add_all(
        Update(
            kind=kind,
            user_id=user_id,
            ready_at=ready_at,
            by_email=by_email and is_on(),
            **columns,
        )
        for user_id in user_ids
    )


def _unseen(db: Session, *which) -> list[Update]:
    """Those about a date of an event. They can still change, because nobody saw them in the app."""
    return list(
        db.scalars(
            select(Update)
            .where(Update.seen_at.is_(None), Update.start_datetime.isnot(None), *which)
            .order_by(Update.id)
            .with_for_update()
        )
    )


def dates_to_come(db: Session, event_ids: Iterable[int]) -> list[EventOccurrence]:
    now = datetime.now(timezone.utc)
    return list(
        db.scalars(
            select(EventOccurrence)
            .where(
                EventOccurrence.event_id.in_(event_ids),
                EventOccurrence.start_datetime > now,
            )
            .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
        )
    )


# ---- Spots


class Line(NamedTuple):
    """Everyone who said yes to a date, in the order they did. The first `spots` of them are in."""

    shown: EventOccurrence
    people: list[int]
    spots: int | None


Lines = dict[tuple[int, datetime], Line]


def load_lines(db: Session, events: Iterable[Event]) -> Lines:
    spots = {event.id: event.spots for event in events}
    if not spots:
        return {}
    in_line = load_answers(db, spots)
    return {
        (shown.event_id, shown.start_datetime): Line(
            shown,
            list(in_line(shown.event_id, day_key(shown))),
            spots[shown.event_id],
        )
        for shown in dates_to_come(db, spots)
    }


def tell_line(
    db: Session,
    before: Lines,
    after: Lines,
    by: User,
    held: Collection[tuple[int, int]] = (),
) -> None:
    """Whoever got or lost a spot, on each date that they signed up for. Who goes every time hears of the next one. `held`: (event id, user id) of those who were its hosts until now, and hear it when they have to wait."""
    every_time = {
        (event_id, user_id)
        for user_id, event_id in db.execute(
            select(EVERY_TIME.c.user_id, EVERY_TIME.c.event_id).where(
                EVERY_TIME.c.event_id.in_({event_id for event_id, _ in after})
            )
        )
    }
    found: dict[tuple[int, int, datetime | None], tuple[str, datetime, dict]] = {}
    for at, (shown, people, spots) in after.items():
        if at not in before:
            continue
        _, were, had = before[at]
        was_in, is_in = set(were[:had]), set(people[:spots])
        for id_ in people:
            was_host = (shown.event_id, id_) in held
            same = id_ not in were or (id_ in was_in) == (id_ in is_in)
            knows = id_ in is_in if was_host else same or id_ == by.id
            if knows:
                continue
            kind = "in" if id_ in is_in else "waiting"
            start = shown.start_datetime
            is_each = (shown.event_id, id_) in every_time
            about = (shown.event_id, id_, None if is_each else start)
            found.setdefault(about, (kind, start, {"held": True} if was_host else {}))
    if not found:
        return
    unseen = {
        (update.event_id, update.user_id, update.start_datetime): update
        for update in _unseen(
            db,
            Update.kind.in_(("in", "waiting")),
            tuple_(Update.event_id, Update.user_id).in_({key[:2] for key in found}),
        )
    }
    for (event_id, user_id, _), (kind, start, facts) in found.items():
        last = unseen.get((event_id, user_id, start))
        if last:
            db.delete(last)
        # Whoever never heard of the last change knows nothing that this one changes.
        if not last or last.emailed_at:
            _add(
                db,
                kind,
                [user_id],
                event_id=event_id,
                start_datetime=start,
                facts=facts,
            )


def tell_spots(db: Session, event: Event, had: int | None, by: User) -> None:
    """Call it after the number of spots changed."""
    after = load_lines(db, [event])
    before = {at: line._replace(spots=had) for at, line in after.items()}
    tell_line(db, before, after, by)


@contextmanager
def lines_move(db: Session, which: ColumnElement[bool], by: User) -> Generator[None]:
    """Around a change of who holds these events or who is there at all, because who holds one is not in line. Whoever gets a spot by it hears of that, and whoever stops to hold one is last in line, and hears it if they have to wait."""
    is_coming = exists().where(
        EventOccurrence.event_id == Event.id,
        EventOccurrence.start_datetime > datetime.now(timezone.utc),
    )
    # Locked in the same order as when people answer.
    events = db.scalars(
        select(Event)
        .where(which, Event.guest_list, is_coming)
        .order_by(Event.id)
        .with_for_update()
    ).all()
    before = load_lines(db, events)
    left = select(Event).where(Event.id.in_([event.id for event in events]))
    yield
    db.flush()
    after = load_lines(db, db.scalars(left))
    new = {
        (event_id, id_)
        for (event_id, start), line in after.items()
        for id_ in set(line.people) - set(before[event_id, start].people)
    }
    now = datetime.now(timezone.utc)
    for table, since in ((UserSavedEvent, "saved_at"), (GoingDate, "answered_at")):
        db.execute(
            update_(table)
            .where(tuple_(table.event_id, table.user_id).in_(new))
            .values({since: now}),
            execution_options={"synchronize_session": False},
        )
    after = load_lines(db, db.scalars(left)) if new else after
    tell_line(db, before, after, by, held=new)


def forget(db: Session, event: Event, day: date | None, user_id: int) -> None:
    """Call it when someone leaves: what they have not heard is nothing to them any more."""
    ids = [event.id] if day or stands_alone(event) else same_title(event)
    if not event.recurrence_rules:
        day = None
    forget_confirmations(db, [(event.id, day)], user_id)
    for update in _unseen(db, Update.user_id == user_id, Update.event_id.in_(ids)):
        start = update.start_datetime
        if not day or start and day_of(start, event.event_timezone) == day:
            db.delete(update)


def tell_removed(db: Session, shown: EventOccurrence, user_id: int, by: User) -> None:
    """A host took them off the guest list."""
    _add(
        db,
        "removed",
        [user_id],
        event_id=shown.event_id,
        start_datetime=shown.start_datetime,
        facts={"by_id": by.id},
    )


def forget_removed(db: Session, event: Event, user_id: int) -> None:
    """They signed up again."""
    db.execute(
        delete(Update).where(
            Update.user_id == user_id,
            Update.event_id == event.id,
            Update.kind == "removed",
        )
    )


# ---- What a host changes


# The message, who signs it, and the id of who wrote it.
Quote = tuple[str, str, int]


def _signature(db: Session, event: Event, by: User) -> str:
    """Who wrote a message, and for which of the hosts. A site admin does not speak for one."""
    for host in hosts_of(event):
        admin = db.get(Admin, (by.id, host.id))
        if admin and admin.role in ORG_ROLES:
            name = name_of(by)
            return name if name == host.name else f"{name}, {host.name}"
    return "CMU Cal"


def quote_of(
    db: Session, event: Event, by: User | None, message: str | None
) -> Quote | None:
    """What the host said, and who that is. Call it before the event is deleted."""
    return (message, _signature(db, event, by), by.id) if message and by else None


def tell_changes(
    db: Session,
    event_ids: Iterable[int],
    changes: Changes,
    by: User | None = None,
    message: str | None = None,
) -> None:
    """Call it with what build_occurrences() gave. `by`: whoever changed it, if it was not an import."""
    moves, canceled = changes
    if by is None:
        # An import can write the same place in another way.
        moves = [move for move in moves if move.start != move.was]
        canceled = _not_listed_again(db, canceled)
        titles = select(Event.org_id, Event.title).where(
            Event.id.in_({move.event_id for move in moves})
        )
        moved = {tuple(row) for row in db.execute(titles)}
        gone = {(row.org_id, row.title) for row in canceled}
        if len(moved | gone) > MOST_TOLD:
            log.error(
                "An import moved %s and canceled %s events that people go to. That may be a mistake, so nobody was told",
                len(moved),
                len(gone),
            )
            return
    event = db.get_one(Event, next(iter(event_ids))) if message else None
    quote = quote_of(db, event, by, message) if event else None
    tell_canceled(db, canceled, by, quote)
    _tell_moved(db, moves, by, quote)


def _not_listed_again(db: Session, canceled: list[Cancellation]) -> list[Cancellation]:
    """Forgets those that are still on: some sites give an event another number."""
    same = tuple_(
        EventOccurrence.org_id, EventOccurrence.title, EventOccurrence.start_datetime
    )
    wanted = {(row.org_id, row.title, row.start_datetime) for row in canceled}
    still_on = {
        tuple(row) for row in db.execute(select(*same.clauses).where(same.in_(wanted)))
    }
    gone = []
    for row in canceled:
        if (row.org_id, row.title, row.start_datetime) in still_on:
            db.delete(row)
        else:
            gone.append(row)
    return gone


def _tell_moved(
    db: Session, moves: list[Move], by: User | None, quote: Quote | None
) -> None:
    now = datetime.now(timezone.utc)
    moves = [
        move
        for move in moves
        if move.was_end > now
        and (move.start != move.was or not same_place(move.was_place, move.place))
    ]
    if not moves:
        return
    ids = {move.event_id for move in moves}
    to = {(move.event_id, move.start): move for move in moves}
    dates = {
        at: shown
        for shown in dates_to_come(db, ids)
        # Those who go to one week of another section see it on their calendar.
        if (at := (shown.event_id, shown.start_datetime)) in to
        and not shown.event.is_class
    }
    in_line = load_answers(db, ids, with_hosts=True)
    people = {at: in_line(at[0], day_key(shown)) for at, shown in dates.items()}

    def series(user_id: int, shown: EventOccurrence) -> tuple:
        return user_id, shown.org_id, shown.title

    # Who goes every time hears of the next date, not of each.
    count = Counter(series(id_, dates[at]) for at in dates for id_ in people[at])
    told = {(by.id, shown.org_id, shown.title) for shown in dates.values() if by}
    was = {(move.event_id, move.was): move for move in moves}
    for update in _unseen(db, Update.event_id.in_(ids)):
        move = was.get((update.event_id or 0, update.start_datetime or now))
        if not move:
            continue
        # Whatever it is about, it follows its date.
        update.start_datetime = move.start
        shown = dates.get((move.event_id, move.start))
        if update.kind != "moved" or not shown:
            continue
        who = series(update.user_id, shown)
        if who in told:
            db.delete(update)
            continue
        told.add(who)
        # What an email said is what they know. Otherwise it is what it was at first.
        facts = _before(move) if update.emailed_at else update.facts
        later = facts.get("later") or count[who] > 1
        update.facts = {**facts, "later": later, **({"quote": quote} if quote else {})}
        update.ready_at, update.emailed_at = now + HOLD, None
        update.by_email = is_on()

    for at, shown in dates.items():
        for id_ in people[at]:
            who = series(id_, shown)
            if who in told:
                continue
            told.add(who)
            facts = {**_before(to[at]), "later": count[who] > 1, "quote": quote}
            _add(
                db,
                "moved",
                [id_],
                HOLD,
                event_id=shown.event_id,
                start_datetime=shown.start_datetime,
                facts=facts,
            )


def _before(move: Move) -> dict:
    return {"was": move.was.isoformat(), "was_place": move.was_place}


def tell_called_off(db: Session, canceled: list[Cancellation]) -> None:
    """Of events whose source says so itself. That is no mistake, however many there are, as on a day with snow."""
    tell_canceled(db, _not_listed_again(db, canceled), None, None)


def _runners(db: Session, event: Event) -> Collection[int]:
    """Everyone who runs an event, for either of its hosts."""
    return db.scalars(
        select(User.id)
        .join(Admin, Admin.user_id == User.id)
        .join(Event, is_run_by_admin())
        .where(Event.id == event.id, User.oidc_sub.is_not(None))
        .distinct()
    ).all()


def tell_problem(
    db: Session, event: Event, shown: EventOccurrence | None, by: User, text: str
) -> None:
    """What someone reported about an event, for the people who run it. They do not hear from whom."""
    _add(
        db,
        "problem",
        set(_runners(db, event)) - {by.id},
        by_email=False,
        event_id=event.id,
        # Of a date that is over it is still said, beside the next one.
        start_datetime=shown.start_datetime
        if shown and shown.over_at > datetime.now(timezone.utc)
        else None,
        facts={"quote": [text], "by_id": by.id},
    )


def tell_gone(db: Session, parts: list[Event]) -> bool:
    """Everyone who runs an event that its source no longer has. It stays here, so they may have to cancel it. False if nobody runs it. `parts`: all series that it is by now. Call it while the first one still says where it is from."""
    event = parts[0]
    people = _runners(db, event)
    if people and (coming := dates_to_come(db, [part.id for part in parts])):
        site = None if event.calendar_source_id else site_of(event.source_url or "")
        _add(
            db,
            "gone",
            people,
            by_email=False,
            event_id=coming[0].event_id,
            facts={"site": site},
        )
    return bool(people)


def site_of(url: str) -> str:
    """ "TartanConnect" or "events.cmu.edu"."""
    host = urlsplit(url).hostname or "another site"
    return "TartanConnect" if host.startswith("tartanconnect.") else host


def tell_taken_down(
    db: Session, canceled: list[Cancellation], by: User, is_sure: bool = False
) -> None:
    """Call it after a club or a linked calendar is deleted with its events. Each person hears of it once, however many they go to. Unless it `is_sure` that nothing takes its place, the limit for imports counts here too."""
    canceled = _not_listed_again(db, canceled)
    if is_sure or len({row.title for row in canceled}) <= MOST_TOLD:
        tell_canceled(db, canceled, by, None, at_once=True)


def tell_canceled(
    db: Session,
    canceled: list[Cancellation],
    by: User | None,
    quote: Quote | None,
    at_once: bool = False,
) -> None:
    """`canceled`: from remember_canceled() for an event that a person deletes, with quote_of() before. `at_once`: one update for all events of a host, and not one for each."""
    forget_confirmations(
        db,
        {
            (row.event_id, day_of(row.start_datetime, row.event_timezone))
            for row in canceled
        },
    )
    theirs: dict[tuple, list[Cancellation]] = {}
    for row in sorted(canceled, key=lambda row: (row.start_datetime, row.event_id)):
        if by and row.user_id == by.id:
            # They canceled it, so nothing of it stays in their week.
            db.expunge(row) if row in db.new else db.delete(row)
            continue
        who = (row.user_id, row.org_id, at_once or row.title)
        theirs.setdefault(who, []).append(row)
    for first, *others in theirs.values():
        # Other events count more than other dates of this one.
        events = {row.title for row in others} - {first.title}
        _add(
            db,
            "canceled",
            [first.user_id],
            HOLD,
            event_id=first.event_id,
            start_datetime=first.start_datetime,
            facts={
                "more": len(events or others),
                "events": bool(events),
                "quote": quote,
            },
        )


def tell_time(db: Session, event: Event, users: Iterable[User], by: User) -> None:
    """Call it once `by` chose a time for an event, for those who had said when they are free."""
    if shown := find_date(event, None):
        _add(
            db,
            "time",
            [user.id for user in users],
            event_id=event.id,
            start_datetime=shown.start_datetime,
            facts={"by": name_of(by), "by_id": by.id},
        )


def tell_guests(
    db: Session,
    shown: EventOccurrence,
    user_ids: list[int],
    by: User,
    message: str,
    can_reply: bool,
) -> None:
    facts: dict[str, Any] = {"quote": quote_of(db, shown.event, by, message)}
    if can_reply:
        facts |= {"by": name_of(by), "reply_to": by.email}
    _add(
        db,
        "message",
        user_ids,
        event_id=shown.event_id,
        start_datetime=shown.start_datetime,
        facts=facts,
    )


def tell_new_host(db: Session, event: Event, second: EventHost, by: User) -> None:
    """Call it once a second host has agreed. Whoever signed up before was told who sees their name and email, and it was not among them."""
    if not event.guest_list:
        return
    in_line = load_answers(db, [event.id])
    people = {
        id_
        for shown in dates_to_come(db, [event.id])
        for id_ in in_line(event.id, day_key(shown))
    }
    told = select(Update.user_id).where(
        Update.event_id == event.id,
        Update.kind == "cohost",
        Update.org_id == second.org_id,
    )
    people -= {by.id, *db.scalars(told)}
    facts = {"by_id": by.id}
    _add(db, "cohost", people, event_id=event.id, org_id=second.org_id, facts=facts)


# ---- Requests


def _people_of(
    db: Session, org_id: int, roles: Iterable[str], but: User
) -> Iterable[int]:
    """Who runs all of it."""
    return db.scalars(
        select(Admin.user_id).where(
            Admin.org_id == org_id,
            Admin.role.in_(roles),
            Admin.category_id.is_(None),
            Admin.user_id != but.id,
        )
    ).all()


def tell_host_asked(db: Session, event: Event, second: EventHost, by: User) -> None:
    """Everyone who can answer for it. Asked again, nobody hears of it twice. A person without an account hears of it when they first sign in."""
    people: set[int] = set()
    if second.andrew_id:
        user = get_user_by_email(db, f"{second.andrew_id}@{ANDREW_DOMAIN}")
        if user and user.oidc_sub:
            people = {user.id}
    elif second.org_id:
        people = set(_people_of(db, second.org_id, ORG_ROLES, by))
    told = select(Update.user_id).where(
        Update.event_id == event.id,
        Update.kind == "host",
        Update.org_id.is_not_distinct_from(second.org_id),
    )
    people -= set(db.scalars(told))
    facts = {"by_id": by.id}
    _add(db, "host", people, event_id=event.id, org_id=second.org_id, facts=facts)


def tell_answered(
    db: Session, hosts: list[EventHost], answer: Literal["yes", "no", "left"], by: User
) -> None:
    """The people of the first host hear what became of their invite. `hosts`: the same one of each series that goes on with the event."""
    coming = dates_to_come(db, [each.event_id for each in hosts])
    if not coming:
        return
    second = hosts[0]
    who = name_of(by) if second.andrew_id or not second.org else second.org.name
    _add(
        db,
        "answered",
        _people_of(db, second.event.org_id, ORG_ROLES, by),
        by_email=False,
        event_id=coming[0].event_id,
        facts={"by": who, "by_id": by.id, "answer": answer},
    )


def tell_invites(db: Session, claim: Claim) -> None:
    """The first person of a host hears of what it was asked to co-host while nobody was there."""
    invites = select(EventHost.event_id).where(
        EventHost.org_id == claim.org_id, ~EventHost.agreed
    )
    told = select(Update.event_id).where(
        Update.user_id == claim.user_id,
        Update.kind == "host",
        Update.event_id.is_not(None),
    )
    for event_id in db.scalars(invites.where(EventHost.event_id.not_in(told))):
        _add(db, "host", [claim.user_id], event_id=event_id, org_id=claim.org_id)


def tell_asked(db: Session, claim: Claim, by: User) -> None:
    """The admins of the host. Without any, site admins see it, see load_open_claims()."""
    if claim.org_id:
        people = _people_of(db, claim.org_id, ["admin"], by)
        _add(db, "claim", people, org_id=claim.org_id, claim_id=claim.id)


def tell_added(db: Session, admin: Admin, by: User) -> None:
    """Whoever is added to a host or becomes its admin. Someone without an account hears of it when they first sign in."""
    if admin.user_id == by.id:
        return
    db.execute(
        delete(Update).where(
            Update.user_id == admin.user_id,
            Update.kind == "added",
            Update.org_id == admin.org_id,
        )
    )
    facts = {"by": name_of(by), "by_id": by.id, "role": admin.role}
    _add(db, "added", [admin.user_id], org_id=admin.org_id, facts=facts)


def tell_decided(db: Session, claim: Claim, by: User) -> None:
    if claim.user_id != by.id:
        _add(db, "decided", [claim.user_id], org_id=claim.org_id, claim_id=claim.id)
