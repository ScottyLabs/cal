"""What people hear about the events they go to: that they are signed up or wait, that they are in, and that it moved or is canceled."""

from collections import Counter
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import delete, exists, or_, select, tuple_
from sqlalchemy.orm import Session

from app.emails.letter import Letter, Link, Picture
from app.emails.words import (
    building_of,
    clock,
    directions_url,
    event_url,
    google_url,
    is_known,
    load_buildings,
    place_name,
    poster_url,
    short_day,
    web_url,
    when,
)
from app.models.event_occurrence import Move
from app.models.event_page import find_date
from app.models.going import day_of, load_answers
from app.models.models import (
    Admin,
    Cancellation,
    Email,
    Event,
    EventOccurrence,
    Place,
    User,
)
from app.models.organization import own_host_name
from app.models.recurrence_rule import how_it_repeats
from app.models.schedule_sections import SOC_SOURCE_URL
from app.models.user import name_of
from app.services.calendar_file import calendar_file
from app.services.email import UNSENT, is_on, queue, to_send
from app.utils.auth import ORG_ROLES

# What someone was told about their place in line.
LINE = ("signed_up", "waiting", "in")
# So long a host can still change it again, or take it back, before anyone hears of it.
HOLD = timedelta(minutes=5)


# ---- What emails about events have in common


def day_key(shown: EventOccurrence) -> date | None:
    """The day as in Going: none for an event with one date, which can move."""
    if not shown.event.recurrence_rules:
        return None
    return day_of(shown.start_datetime, shown.event.event_timezone)


def _dates_to_come(db: Session, event_ids: Iterable[int]) -> list[EventOccurrence]:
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


def draw(letter: Letter, shown: EventOccurrence, buildings: list[Place]) -> None:
    """Adds its poster, when and where it is, and how to get there."""
    host = shown.event.org.name
    building = building_of(shown.location, buildings)
    letter.poster = Picture(poster_url(shown), f"{shown.title}, {host}")
    letter.facts += [str(when(shown)), place_name(shown.location, building)]
    if building:
        alt = f"Map of campus with {building.name or building.code}"
        letter.map = Picture(web_url(f"/places/{building.code}/map.png"), alt)
        letter.buttons.append(Link("Directions", directions_url(building)))


# ---- Their place in line


def tell_signed_up(db: Session, event: Event, day: date | None, user: User) -> None:
    """Call it after someone said yes, for the whole event without a `day`. Whoever says it again was told before."""
    if not is_on() or not event.guest_list or _is_own(event, user.id):
        return
    shown = find_date(event, day)
    if not shown or shown.end_datetime < datetime.now(timezone.utc):
        return
    answers = load_answers(db, [event.id])(event.id, day_key(shown))
    dates = [shown]
    if day is None and event.recurrence_rules:
        dates = _dates_to_come(db, [event.id]) or dates
    email = _line_email(db, dates, answers, user.id, None, load_buildings(db))
    queue(db, [email])


def _is_own(event: Event, user_id: int) -> bool:
    """Who holds an event under their own name is there anyway."""
    return event.org.unique_name == own_host_name(user_id)


def tell_the_line(db: Session) -> None:
    """Whoever has or lost a spot since they were last told hears of it. The line says who is in, so it does not matter what changed it: someone left, their account is gone, or the host changed the number of spots."""
    if not is_on():
        return
    waited = select(Email.event_id).where(Email.kind == "waiting")
    to_come = exists().where(
        EventOccurrence.event_id == Event.id,
        EventOccurrence.start_datetime > datetime.now(timezone.utc),
    )
    ids = db.scalars(
        select(Event.id).where(
            Event.guest_list,
            or_(Event.spots.isnot(None), Event.id.in_(waited)),
            to_come,
        )
    ).all()
    if not ids:
        return
    dates = _dates_to_come(db, ids)
    days: dict[int, set[str | None]] = {}
    for shown in dates:
        days.setdefault(shown.event_id, set()).add(_iso(day_key(shown)))
    told: dict[tuple[int, int, str], list[Email]] = {}
    for email in db.scalars(
        select(Email)
        .where(Email.event_id.in_(ids), Email.kind.in_(LINE))
        .order_by(Email.id)
    ):
        stay = (email.event_id or 0, email.user_id or 0, email.facts["since"])
        told.setdefault(stay, []).append(email)

    load = load_answers(db, ids)
    buildings = load_buildings(db)
    emails, seen = [], set()
    for shown in dates:
        event = shown.event
        answers = load(event.id, day_key(shown))
        for place, (user_id, since) in enumerate(answers.items()):
            stay = (event.id, user_id, _since(since))
            # Who goes every time hears about one date at a time.
            if stay in seen or _is_own(event, user_id):
                continue
            seen.add(stay)
            said = told.get(stay, [])
            this = _iso(day_key(shown))
            # Of this date, or of one that is not there any more, because it moved to this day.
            of_date = [e for e in said if e.facts["day"] == this] or [
                e for e in said if e.facts["day"] not in days[event.id]
            ]
            last = of_date[-1] if of_date else None
            waits = event.spots is not None and place >= event.spots
            if waits != (last is not None and last.kind == "waiting"):
                emails.append(
                    _line_email(db, [shown], answers, user_id, last, buildings)
                )
    queue(db, emails)


def _iso(day: date | None) -> str | None:
    return day.isoformat() if day else None


def _since(answered_at: datetime) -> str:
    return answered_at.astimezone(timezone.utc).isoformat()


def _line_email(
    db: Session,
    dates: list[EventOccurrence],
    answers: dict[int, datetime],
    user_id: int,
    last: Email | None,
    buildings: list[Place],
) -> dict:
    """What someone hears about their place among the `answers`. `dates`: the one it is about, and the later ones they said yes to with it. `last`: what they were told before."""
    shown, *later = dates
    event = shown.event
    place = list(answers).index(user_id)
    waits = event.spots is not None and place >= event.spots
    since, day = _since(answers[user_id]), _iso(day_key(shown))

    leave = "take your name off the list"
    if event.spots:
        leave = "give up your spot so the next person gets it"
    text = f"If you can't go, {leave}."
    if waits:
        kind, title = "waiting", "You're on the waitlist"
        number = place + 1 - (event.spots or 0)
        text = f"You're number {number} in line. We'll email you if you get a spot."
        if last:
            text = f"There are fewer spots now. {text}"
    elif last:
        kind, title = "in", "You're in"
        text = f"You were on the waitlist, and now you have a spot. {text}"
    else:
        kind, title = "signed_up", "You're signed up"

    letter = Letter(
        subject=f"{title}: {shown.title}",
        preview=_glance(shown),
        title=title,
        text=text,
        why="You get this because you signed up on CMU Cal. The hosts see your name and email.",
    )
    view = Link("View event page", event_url(shown))
    # A connected Google Calendar has it by itself, and a link can only add one date.
    if waits or later or db.get_one(User, user_id).calendar_id:
        letter.buttons = [view]
    else:
        letter.buttons = [Link("Add to Google Calendar", google_url(shown))]
        letter.link = view
    draw(letter, shown, buildings)
    if later:
        rule = event.recurrence_rules[0]
        weekly = how_it_repeats(rule.frequency, rule.interval) == "weekly"
        letter.facts.insert(1, "Every week" if weekly else "And its later dates")

    ics = None
    if not waits:
        calendar = calendar_file(dates)
        calendar.add("method", "PUBLISH")
        ics = calendar.to_ical().decode()
    return to_send(
        letter,
        kind,
        f"line:{event.id}:{day}:{user_id}:{since}:{last.id if last else 0}",
        user_id=user_id,
        event_id=event.id,
        facts={"since": since, "day": day},
        ics=ics,
    )


def _glance(shown: EventOccurrence) -> str:
    where = f", {shown.location}" if is_known(shown.location) else ""
    return f"{when(shown)}{where}"


def forget_unsent(db: Session, event: Event, day: date | None, user_id: int) -> None:
    """Call it when someone leaves: what has not gone out yet is not true any more."""
    emails = db.scalars(
        select(Email)
        .where(
            Email.event_id == event.id,
            Email.user_id == user_id,
            Email.kind.in_((*LINE, "moved")),
            UNSENT,
        )
        .with_for_update()
    )
    for email in emails:
        if not (day and event.recurrence_rules) or (
            email.facts["day"] == day.isoformat()
        ):
            db.delete(email)


# ---- What a host changes


def _signature(db: Session, org_id: int, host: str, by: User) -> str:
    """Who wrote a message. A site admin does not speak for a host."""
    admin = db.get(Admin, (by.id, org_id))
    if not admin or admin.role not in ORG_ROLES:
        return "CMU Cal"
    name = name_of(by)
    return name if name == host else f"{name}, {host}"


def _same_place(one: str, other: str) -> bool:
    return one.split() == other.split()


def tell_moved(
    db: Session,
    event_ids: Iterable[int],
    moves: Iterable[Move],
    by: User | None = None,
    message: str | None = None,
) -> None:
    """Call it after the dates of these events were built again. `by`: whoever changed it, if it was not an import.

    An email that is still held says what is true now, and none is left if that is what the person knew all along.
    """
    if not is_on():
        return
    now = datetime.now(timezone.utc)
    held = db.scalars(
        select(Email)
        .where(Email.kind == "moved", Email.event_id.in_(list(event_ids)), UNSENT)
        .order_by(Email.id)
        .with_for_update()
    ).all()
    moves = sorted(
        (
            move
            for move in moves
            if move.was_end > now
            # An import can write the same place in another way.
            and (
                move.start != move.was
                or (by and not _same_place(move.was_place, move.place))
            )
        ),
        key=lambda move: move.start,
    )
    ids = {email.event_id for email in held if email.event_id} | {
        move.event_id for move in moves
    }
    if not ids:
        return
    dates = {
        (shown.event_id, shown.start_datetime): shown
        for shown in _dates_to_come(db, ids)
        # Those who go to one week of another section see it on their calendar.
        if shown.event.source_url != SOC_SOURCE_URL
    }
    load = load_answers(db, ids)
    lines = {
        at: {user_id: place for place, user_id in enumerate(load(at[0], day_key(date)))}
        for at, date in dates.items()
    }
    # What each person hears: the date, and what they knew before.
    news: list[tuple[int, EventOccurrence, dict, str]] = []
    told = set()

    moved = {(move.event_id, move.was): move for move in moves}
    for email in held:
        facts, user_id = dict(email.facts), email.user_id or 0
        at = (email.event_id or 0, datetime.fromisoformat(facts["start"]))
        if move := moved.get(at):
            at = (move.event_id, move.start)
        shown = dates.get(at)
        if not shown or user_id not in lines[at]:
            continue
        if move:
            told.add((user_id, shown.org_id, shown.title))
        news.append((user_id, shown, facts, email.key))
    db.execute(delete(Email).where(Email.id.in_([email.id for email in held])))

    more = Counter()
    for move in moves:
        at = (move.event_id, move.start)
        if not (shown := dates.get(at)):
            continue
        for user_id in lines[at]:
            # Who goes every time hears of the next date, not of each.
            series = (user_id, shown.org_id, shown.title)
            more[series] += 1
            if series in told or (by and user_id == by.id):
                continue
            told.add(series)
            was = {"was": move.was.isoformat(), "was_place": move.was_place}
            key = f"moved:{shown.event_id}:{user_id}:{shown.event_saved_at.isoformat()}"
            news.append((user_id, shown, was, key))

    buildings = load_buildings(db)
    emails = []
    for user_id, shown, facts, key in news:
        was = datetime.fromisoformat(facts["was"])
        same_place = _same_place(shown.location, facts["was_place"])
        if shown.start_datetime == was and same_place:
            continue
        if message and by:
            host = shown.event.org.name
            facts["quote"] = [message, _signature(db, shown.org_id, host, by)]
        many = more[user_id, shown.org_id, shown.title] > 1
        facts["later"] = facts.get("later", False) or many
        facts["start"] = shown.start_datetime.isoformat()
        facts["day"] = _iso(day_key(shown))
        place = lines[shown.event_id, shown.start_datetime][user_id]
        emails.append(
            to_send(
                _moved(shown, facts, place, buildings),
                "moved",
                key,
                user_id=user_id,
                event_id=shown.event_id,
                facts=facts,
                hold=HOLD,
            )
        )
    queue(db, emails)


def _moved(
    shown: EventOccurrence, facts: dict, place: int, buildings: list[Place]
) -> Letter:
    event, time = shown.event, when(shown)
    was = datetime.fromisoformat(facts["was"]).astimezone(time.start.tzinfo)
    was_place = facts["was_place"]
    building = building_of(shown.location, buildings)
    where = place_name(shown.location, building)
    if was == time.start:
        old = was_place if is_known(was_place) else None
        new = shown.location if is_known(shown.location) else where
    else:
        name = clock
        if time.all_day or was.date() != time.start.date():
            name = short_day
        old, new = name(was), name(time.start)
        if is_known(was_place):
            same = _same_place(shown.location, was_place)
            where = (
                f"{shown.location}, same place" if same else f"{where}, was {was_place}"
            )

    page = event_url(shown)
    buttons = [Link("View event page", page)]
    # These open the page, where a button does it. Mail scanners follow links by themselves.
    if event.spots is not None and place >= event.spots:
        why = "you're on the waitlist"
        buttons.append(Link("Leave the waitlist", page))
    elif event.guest_list:
        why = "you signed up"
        leave = "Give up my spot" if event.spots else "Take my name off the list"
        buttons.append(Link(leave, page))
    else:
        why = "you're going"
    return Letter(
        subject=f"Moved to {new}: {shown.title}",
        preview=_glance(shown),
        about=f"{shown.title} moved",
        crossed_out=old,
        large=new,
        facts=[str(time), where],
        quote=facts.get("quote"),
        text="Later dates moved too." if facts["later"] else None,
        buttons=buttons,
        why=f"You get this because {why}. Your calendar on CMU Cal is already up to date.",
    )


def tell_canceled(
    db: Session,
    canceled: Iterable[Cancellation],
    by: User | None = None,
    message: str | None = None,
) -> None:
    """Call it with what remember_canceled() gave, after the events are deleted and an import has added its new ones."""
    if not is_on():
        return
    rows = sorted(canceled, key=lambda row: (row.start_datetime, row.event_id))
    if not rows:
        return
    # Nobody needs to hear that they are signed up, or that it moved.
    db.execute(
        delete(Email).where(
            Email.event_id.in_({row.event_id for row in rows}),
            Email.kind.in_((*LINE, "moved")),
            UNSENT,
        )
    )
    # Some sites give an event another number, and it is still on.
    still_on = set()
    if by is None:
        same = tuple_(
            EventOccurrence.org_id,
            EventOccurrence.title,
            EventOccurrence.start_datetime,
        )
        wanted = {(row.org_id, row.title, row.start_datetime) for row in rows}
        for found in db.execute(select(*same.clauses).where(same.in_(wanted))):
            still_on.add(tuple(found))
    first: dict[tuple, Cancellation] = {}
    more = Counter()
    for row in rows:
        if (row.org_id, row.title, row.start_datetime) in still_on:
            continue
        if by and row.user_id == by.id:
            continue
        series = (row.user_id, row.org_id, row.title)
        first.setdefault(series, row)
        more[series] += 1

    signed = _signature(db, rows[0].org_id, rows[0].host, by) if by else ""
    quote = (message, signed) if message else None
    emails = []
    for series, row in first.items():
        letter = _canceled(row, more[series] - 1, quote)
        day = day_of(row.start_datetime, row.event_timezone)
        key = f"canceled:{row.event_id}:{row.user_id}:{day}"
        emails.append(
            to_send(
                letter,
                "canceled",
                key,
                user_id=row.user_id,
                event_id=row.event_id,
                hold=HOLD,
            )
        )
    queue(db, emails)


def _canceled(row: Cancellation, more: int, quote: tuple[str, str] | None) -> Letter:
    time = when(row)
    later = None
    if more:
        later = f"The next {more} dates are canceled too."
        if more == 1:
            later = "The next date is canceled too."
    return Letter(
        subject=f"Canceled: {row.title}, {short_day(time.start)}",
        preview=str(time),
        about=row.title,
        large="Canceled",
        facts=[
            str(time),
            f"{row.location}, {row.host}" if is_known(row.location) else row.host,
        ],
        quote=quote,
        text=later,
        why="You get this because it was on your calendar on CMU Cal. It is crossed out there now.",
    )
