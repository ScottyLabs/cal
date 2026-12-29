"""What emails say about events and requests: that someone is signed up or waits, and every Update, whose letter is written when it is sent."""

from collections.abc import Iterable
from datetime import date, datetime, timezone

from sqlalchemy import Text, cast, delete, or_, select, tuple_
from sqlalchemy.orm import Session

from app.emails.letter import Letter, Link, Picture
from app.emails.words import (
    building_of,
    clock,
    directions_url,
    event_url,
    google_url,
    host_url,
    is_known,
    load_buildings,
    manage_url,
    place_name,
    poster_url,
    short_day,
    web_url,
    when,
)
from app.models.event_page import find_date
from app.models.going import day_key, load_answers
from app.models.hosts import host_names
from app.models.models import (
    Cancellation,
    Claim,
    Email,
    Event,
    EventOccurrence,
    Organization,
    Place,
    Update,
    User,
)
from app.models.recurrence_rule import how_it_repeats
from app.models.update import News, load_news, same_place
from app.models.user import name_of
from app.services.calendar_file import calendar_file
from app.services.email import UNSENT, is_on, queue, to_send, written

# How many letters are written at once.
BATCH = 50


# ---- What emails about events have in common


def draw(letter: Letter, shown: EventOccurrence, buildings: list[Place]) -> None:
    """Adds its poster, when and where it is, and how to get there."""
    building = building_of(shown.location, buildings)
    alt = f"{shown.title}, {host_names(shown.event)}"
    letter.poster = Picture(poster_url(shown), alt)
    letter.facts += [str(when(shown)), place_name(shown.location, building)]
    if building:
        alt = f"Map of campus with {building.name or building.code}"
        letter.map = Picture(web_url(f"/places/{building.code}/map.png"), alt)
        letter.buttons.append(Link("Directions", directions_url(building)))


def _link(letter: Letter, shown: EventOccurrence, can_add: bool) -> None:
    """To its page, and into Google Calendar. A connected one has it by itself, and a link can only add one date."""
    view = Link("View event page", event_url(shown))
    if can_add:
        letter.buttons = [Link("Add to Google Calendar", google_url(shown))]
        letter.link = view
    else:
        letter.buttons = [view]


def _file(dates: list[EventOccurrence]) -> str:
    calendar = calendar_file(dates)
    calendar.add("method", "PUBLISH")
    return calendar.to_ical().decode()


def _glance(shown: EventOccurrence) -> str:
    where = f", {shown.location}" if is_known(shown.location) else ""
    return f"{when(shown)}{where}"


# ---- Signing up


def confirm(db: Session, event: Event, day: date | None, user: User) -> None:
    """Call it after someone said yes, for the whole event without a `day`. Whoever says it again was told before."""
    if not is_on() or not event.guest_list:
        return
    now = datetime.now(timezone.utc)
    rule = event.recurrence_rules[0] if event.recurrence_rules else None
    if day is None and rule:
        # Without one that is on, which they can have skipped.
        coming = [each for each in event.event_occurrences if each.start_datetime > now]
        dates = sorted(coming, key=lambda each: each.start_datetime)
    else:
        found = find_date(event, day)
        dates = [found] if found and found.over_at >= now else []
    if not dates:
        return
    shown = dates[0]

    answers, place = _place_in_line(db, shown, user.id)
    if user.id not in answers:
        # They hold it.
        return
    since = answers[user.id].astimezone(timezone.utc).isoformat()
    if place >= 0:
        letter = _waiting(shown, place)
    else:
        letter = _signed_up(shown, "You're signed up")
        _link(letter, shown, can_add=len(dates) == 1 and not user.calendar_id)
    draw(letter, shown, load_buildings(db))
    if len(dates) > 1 and rule:
        weekly = how_it_repeats(rule) == "weekly"
        letter.facts.insert(1, "Every week" if weekly else "And all later dates")
    about = day_key(shown)
    email = to_send(
        letter,
        "signed_up",
        f"line:{event.id}:{about}:{user.id}:{since}",
        user_id=user.id,
        event_id=event.id,
        facts={"day": about and about.isoformat()},
        ics=None if place >= 0 else _file(dates),
    )
    queue(db, [email])


def _place_in_line(
    db: Session, shown: EventOccurrence, user_id: int
) -> tuple[dict[int, datetime], int]:
    """Since when everyone goes, and how many are before this person on the waitlist, or less than 0 for someone who has a spot."""
    answers = load_answers(db, [shown.event_id])(shown.event_id, day_key(shown))
    spots = shown.event.spots
    if spots is None or user_id not in answers:
        return answers, -1
    return answers, list(answers).index(user_id) - spots


def _what_hosts_see(shown: EventOccurrence) -> str:
    return "name, email and answers" if shown.event.questions else "name and email"


def _why_guest(shown: EventOccurrence) -> str:
    return f"You're receiving this because you signed up on CMU Cal. The hosts can see your {_what_hosts_see(shown)}."


def _signed_up(shown: EventOccurrence, title: str, text: str = "") -> Letter:
    leave = "cancel your sign-up"
    if shown.event.spots:
        leave = "give up your spot so someone else can go"
    return Letter(
        subject=f"{title}: {shown.title}",
        preview=_glance(shown),
        title=title,
        text=f"{text}If you can't make it, {leave}.",
        why=_why_guest(shown),
    )


def _removed(shown: EventOccurrence) -> Letter:
    title = "You're no longer on the guest list"
    text = "The hosts removed you. If you think this is a mistake, contact them."
    return Letter(
        subject=f"{title}: {shown.title}",
        preview=_glance(shown),
        title=title,
        text=text,
        buttons=[Link("View event page", event_url(shown))],
        why=f"You're receiving this because you signed up for {shown.title}.",
    )


def _waiting(shown: EventOccurrence, before: int, text: str = "") -> Letter:
    title = "You're on the waitlist"
    return Letter(
        subject=f"{title}: {shown.title}",
        preview=_glance(shown),
        title=title,
        text=f"{text}You're number {before + 1} in line. We'll email you if you get a spot.",
        buttons=[Link("View event page", event_url(shown))],
        why=_why_guest(shown),
    )


def forget_confirmations(
    db: Session, dates: Iterable[tuple[int, date | None]], user_id: int | None = None
) -> None:
    """What has not gone out yet is not true any more, for one person or for all. `dates`: the ids of events with a day, or None for all of them."""
    pairs = [(event_id, day and day.isoformat()) for event_id, day in dates]
    whole = [event_id for event_id, day in pairs if not day]
    day_said = Email.facts["day"].astext
    gone = delete(Email).where(
        UNSENT,
        Email.kind == "signed_up",
        Email.event_id.in_({event_id for event_id, _ in pairs}),
        or_(
            day_said.is_(None),
            Email.event_id.in_(whole),
            tuple_(Email.event_id, cast(day_said, Text)).in_(pairs),
        ),
    )
    db.execute(gone if user_id is None else gone.where(Email.user_id == user_id))


# ---- Updates


def mail_updates(db: Session) -> None:
    """Writes a letter for each that is ready, still true, and that nobody saw in the app."""
    buildings = load_buildings(db)
    due = (
        select(Update)
        .join(User, User.id == Update.user_id)
        .where(
            Update.by_email,
            Update.emailed_at.is_(None),
            Update.seen_at.is_(None),
            Update.ready_at <= datetime.now(timezone.utc),
            # An email never goes to someone who has no account yet.
            User.oidc_sub.isnot(None),
        )
        .order_by(Update.id)
        .limit(BATCH)
        .with_for_update(of=Update, skip_locked=True)
    )
    while updates := db.scalars(due).all():
        news = load_news(db, Update.id.in_([update.id for update in updates]))
        letters = list(written(db, news, lambda item: [_write(db, item, buildings)]))
        queue(db, [email for _, email in letters])
        true = {item.update.id for item, _ in letters}
        for update in updates:
            if update.id in true:
                update.emailed_at = datetime.now(timezone.utc)
            else:
                update.by_email = False
        db.commit()


def _write(db: Session, news: News, buildings: list[Place]) -> dict:
    update, shown = news.update, news.shown
    is_added = update.kind in ("in", "time")
    facts = {name: update.facts[name] for name in ("reply_to",) if name in update.facts}
    # Who is named in it, so that it can be deleted with their account.
    if quote := update.facts.get("quote"):
        facts["by_id"] = quote[2]
    elif by_id := update.facts.get("by_id") or (news.claim and news.claim.user_id):
        facts["by_id"] = by_id
    return to_send(
        _letter(db, news, buildings),
        update.kind,
        # It can change once more after an email.
        f"update:{update.id}:{update.ready_at.isoformat()}",
        user_id=update.user_id,
        event_id=update.event_id,
        facts=facts,
        ics=_file([shown]) if shown and is_added else None,
    )


def _letter(db: Session, news: News, buildings: list[Place]) -> Letter:
    update, shown, canceled, org, claim, asker, _ = news
    kind, facts = update.kind, update.facts
    if canceled:
        return _canceled(canceled, facts)
    if claim and org and asker and kind == "claim":
        return _claim(claim, org, asker)
    if claim:
        return _decided(claim, org)
    if org and kind == "added":
        return _added(org, facts)
    if not shown:
        raise ValueError(f"Update {update.id} is about nothing")
    if kind == "host":
        return _host(shown, org)
    if kind == "cohost" and org:
        return _new_host(shown, org)
    if kind == "message":
        return _message(shown, facts)
    if kind == "removed":
        return _removed(shown)

    _, before = _place_in_line(db, shown, update.user_id)
    if kind == "moved":
        return _moved(shown, facts, before >= 0, buildings)
    if kind == "waiting":
        why = "The number of spots was reduced. "
        if facts.get("held"):
            why = "You no longer manage this event. "
        letter = _waiting(shown, before, why)
    else:
        if kind == "time":
            letter = _time(shown, facts)
        else:
            text = "A spot opened up for you. "
            letter = _signed_up(shown, "You're in", text)
        user = db.get_one(User, update.user_id)
        _link(letter, shown, can_add=not user.calendar_id)
    draw(letter, shown, buildings)
    return letter


def _time(shown: EventOccurrence, facts: dict) -> Letter:
    start = when(shown).start
    return Letter(
        subject=f"{shown.title}: {short_day(start)}, {clock(start)}",
        preview=_glance(shown),
        title=f"{facts['by']} chose a time",
        text="All its dates are now on your CMU Cal calendar."
        if shown.event.recurrence_rules
        else "It's now on your CMU Cal calendar.",
        why="You're receiving this because you shared when you're free.",
    )


def _moved(
    shown: EventOccurrence, facts: dict, waits: bool, buildings: list[Place]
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
            same = same_place(shown.location, was_place)
            where = (
                f"{shown.location}, same location"
                if same
                else f"{where}, was {was_place}"
            )

    page = event_url(shown)
    buttons = [Link("View event page", page)]
    # These open the page, where a button does it. Mail scanners follow links by themselves.
    if waits:
        why = "you're on the waitlist"
        buttons.append(Link("Leave the waitlist", page))
    elif event.guest_list:
        why = "you signed up"
        leave = "Give up my spot" if event.spots else "Cancel my sign-up"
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
        text="Later dates also moved." if facts["later"] else None,
        buttons=buttons,
        why=f"You're receiving this because {why}. Your CMU Cal calendar is already up to date.",
    )


def _canceled(row: Cancellation, facts: dict) -> Letter:
    time, more = when(row), facts["more"]
    what = "event" if facts.get("events") else "date"
    later = None
    if more:
        later = f"{more} more {what}s were also canceled."
        if more == 1:
            later = f"1 more {what} was also canceled."
    return Letter(
        subject=f"Canceled: {row.title}, {short_day(time.start)}",
        preview=str(time),
        about=row.title,
        large="Canceled",
        facts=[
            str(time),
            f"{row.location}, {row.host}" if is_known(row.location) else row.host,
        ],
        quote=facts["quote"],
        text=later,
        why="You're receiving this because it was on your CMU Cal calendar.",
    )


def _message(shown: EventOccurrence, facts: dict) -> Letter:
    replies = "Replies to this email don't reach the host."
    if "reply_to" in facts:
        replies = f"Replies go to {facts['by']}."
    return Letter(
        subject=shown.title,
        preview=facts["quote"][0],
        title=shown.title,
        facts=[str(when(shown)), place_name(shown.location, None)],
        quote=facts["quote"],
        buttons=[Link("View event page", event_url(shown))],
        why=f"You're receiving this because you signed up for {shown.title}. {replies}",
    )


def _new_host(shown: EventOccurrence, host: Organization) -> Letter:
    title = f"{host.name} is now a co-host of {shown.title}"
    return Letter(
        subject=title,
        preview=str(when(shown)),
        title=title,
        facts=[str(when(shown)), place_name(shown.location, None)],
        text=f"They can see your {_what_hosts_see(shown)}. If you don't want that, cancel your sign-up.",
        buttons=[Link("View event page", event_url(shown))],
        why=f"You're receiving this because you signed up for {shown.title}.",
    )


# ---- Requests


def _host(shown: EventOccurrence, host: Organization | None) -> Letter:
    """`host`: the club or course that is asked, or nobody for the person themselves."""
    asked = host.name if host else "you"
    title = f"{shown.event.org.name} invited {asked} to co-host {shown.title}"
    sees = " and see who signed up" if shown.event.guest_list else ""
    text = f"If you accept, your name appears on the event, and you can edit it{sees}."
    if host:
        text = f"If you accept, the event also appears on the {host.name} page, and everyone who manages it can edit the event{sees}."
    return Letter(
        subject=title,
        preview=str(when(shown)),
        title=title,
        facts=[str(when(shown)), place_name(shown.location, None)],
        text=text,
        buttons=[Link("View invite", event_url(shown))],
        why=f"You're receiving this because you manage {host.name}."
        if host
        else "You're receiving this because you were invited.",
    )


def _claim(claim: Claim, host: Organization, asker: User) -> Letter:
    title = f"{name_of(asker)} asked to manage {host.name}"
    return Letter(
        subject=title,
        preview=claim.note,
        title=title,
        quote=(claim.note, f"{name_of(asker)}, {asker.email}"),
        buttons=[Link("Review request", manage_url(host))],
        why=f"You're receiving this because you manage {host.name}.",
    )


def _added(host: Organization, facts: dict) -> Letter:
    title = f"{facts['by']} added you to {host.name}"
    text = "You can now add events and see who signed up."
    if facts["role"] == "admin":
        title = f"{facts['by']} made you an admin of {host.name}"
        text = "You can now add events, link a calendar, and add other people."
    return Letter(
        subject=title,
        preview=text,
        title=title,
        text=text,
        buttons=[Link("View page", host_url(host))],
        why=f"You're receiving this because you manage {host.name}.",
    )


def _decided(claim: Claim, host: Organization | None) -> Letter:
    name = host.name if host else claim.name
    what = f"{'manage' if host else 'add'} {name}"
    title = f"Your request to {what} was declined"
    text = "If you think this is a mistake, reply to this email."
    buttons = []
    if claim.status == "approved" and host:
        title = f"You can now manage {name}"
        text = "Add events, link a calendar, or add other people."
        buttons = [Link("View page", host_url(host))]
    return Letter(
        subject=title,
        preview=text,
        title=title,
        text=text,
        buttons=buttons,
        why=f"You're receiving this because you asked to {what}.",
    )
