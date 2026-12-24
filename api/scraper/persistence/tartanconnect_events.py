from datetime import datetime, timezone

from sqlalchemy import BigInteger, delete, literal, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from app.models.event_occurrence import regenerate_event_occurrences_by_event_ids
from app.models.models import Category, Event, GoingTitle, Organization, UserSavedEvent
from scraper.monitors.career_club.tartanconnect import BASE_URL, group_url
from scraper.transforms.tartanconnect_groups import HOST_TYPES, match_orgs, name_key


def ensure_host_orgs(db: Session, names: dict[str, str]) -> dict[str, int]:
    """{group id: org id} for {group id: name}.

    A group that is not on the public list, and so was not imported with the others, gets an org here, or shares that of a group with the same name. One with the name of a course or a department is left out.
    """
    orgs = db.query(
        Organization.id,
        Organization.unique_name.label("name"),
        Organization.join_url,
        Organization.type,
    ).order_by(Organization.id)
    others = {org.name for org in orgs if org.type not in HOST_TYPES}
    hosts = [(org.id, org.name, org.join_url) for org in orgs if org.type in HOST_TYPES]
    org_ids = match_orgs(names, hosts)
    by_name = {name_key(name): org_id for org_id, name, _ in reversed(hosts)}
    for group_id, name in names.items():
        if group_id in org_ids:
            continue
        if name_key(name) not in by_name:
            if name in others:
                print(
                    f"skipped the events of {name}: an org of another type has its name"
                )
                continue
            org = Organization(name=name, type="GROUP", join_url=group_url(group_id))
            db.add(org)
            db.flush()
            by_name[name_key(name)] = org.id
        org_ids[group_id] = by_name[name_key(name)]
    return org_ids


def ensure_categories(db: Session, org_ids: set[int], name: str) -> dict[int, int]:
    """{org id: id of its category with this name}"""
    stored = db.query(Category).filter(
        Category.name == name, Category.org_id.in_(org_ids)
    )
    categories = {category.org_id: category for category in stored}
    for org_id in org_ids - categories.keys():
        categories[org_id] = Category(org_id=org_id, name=name)
        db.add(categories[org_id])
    db.flush()
    return {org_id: category.id for org_id, category in categories.items()}


def _identity(event: Event) -> tuple:
    """What events_unique_soc allows once."""
    return (
        event.org_id,
        event.title,
        event.semester,
        event.start_datetime.astimezone(timezone.utc),
        event.end_datetime.astimezone(timezone.utc),
        event.location,
    )


def match_events(listed: list[Event], stored: list[Event]) -> dict[Event, Event]:
    """{listed event: its stored row}

    The link has the id of the event on TartanConnect, and each date of a series has its own. Older imports could leave several rows with one link: the one that says the same is taken, or else the first in `stored`. A listing without a row takes that of an identical one, because clubs post events twice and then take one down.
    """
    matched = {}
    for key in (
        lambda event: (event.source_url, _identity(event)),
        lambda event: event.source_url,
        _identity,
    ):
        taken = set(matched.values())
        rows = {key(row): row for row in reversed(stored) if row not in taken}
        for event in listed:
            if event not in matched and key(event) in rows:
                matched[event] = rows.pop(key(event))
    return matched


def sync_events(
    db: Session, events: list[dict], agent_run_id: int, unfiled_urls: set[str]
) -> None:
    """Make the stored TartanConnect events equal to `events`, which are all that it lists except for `unfiled_urls`.

    An event keeps its row when it changes, so what students decided about it stays. One that is gone is deleted if it was still to come. A manager's version of an event is left as it is.
    """
    fields_of = {Event(**fields): fields for fields in events}
    listed = list(fields_of)
    stored = (
        db.query(Event)
        .options(selectinload(Event.recurrence_rules))
        .filter(
            or_(
                Event.source_url.startswith(f"{BASE_URL}/"),
                Event.org_id.in_({event.org_id for event in listed}),
            )
        )
        # Of the rows with one link, the last import wrote the current one.
        .order_by(Event.agent_run_id.desc(), Event.id.desc())
        .all()
    )
    imported = [
        row
        for row in stored
        if row.agent_run_id and (row.source_url or "").startswith(f"{BASE_URL}/")
    ]
    matched = match_events(listed, imported)

    now = datetime.now(timezone.utc)
    found = set(matched.values())
    gone = [
        row
        for row in imported
        if row not in found
        and row.start_datetime > now
        and row.source_url not in unfiled_urls
    ]
    if len(gone) > max(25, (len(listed) + len(gone)) // 5):
        print(
            f"   warning: {len(gone)} future events are missing from this feed of "
            f"{len(listed)}; skipping deletion in case the feed was incomplete"
        )
        gone = []

    # The import never makes an event repeat, so a rule is a manager's too.
    ours = {
        row: event
        for event, row in matched.items()
        if not row.user_edited and not row.recurrence_rules
    }
    new = [event for event in listed if event not in matched]
    staying = {_identity(row) for row in stored if row not in ours and row not in gone}
    while blocked := [row for row in ours if _identity(ours[row]) in staying]:
        for row in blocked:
            print(f"   skipped, its host has another such event: {ours.pop(row).title}")
            staying.add(_identity(row))
    for event in [event for event in new if _identity(event) in staying]:
        print(f"   skipped, its host has another such event: {event.title}")
        new.remove(event)

    for row in gone:
        print(f"   deleted {row.title} ({row.start_datetime:%Y-%m-%d})")
    db.execute(
        delete(Event).where(Event.id.in_([row.id for row in gone])),
        execution_options={"synchronize_session": False},
    )
    db.query(Event).filter(Event.id.in_([row.id for row in ours])).update(
        {Event.agent_run_id: agent_run_id}
    )

    changed = []
    for row, event in ours.items():
        names = [k for k, v in fields_of[event].items() if getattr(row, k) != v]
        if names:
            changed.append(row)
            print(f"   updated {row.title}: {', '.join(names)}")
        if "title" in names or "org_id" in names:
            _keep_going(db, row)
    # Dates of a series can trade places, so all of them leave theirs first.
    for row in changed:
        row.semester = f"moving {row.id}"
    db.flush()
    for row in changed:
        for name, value in fields_of[ours[row]].items():
            setattr(row, name, value)
        row.last_updated_at = now
    for event in new:
        event.agent_run_id = agent_run_id
        db.add(event)
    db.flush()

    regenerate_event_occurrences_by_event_ids(db, [e.id for e in [*ours, *new]])
    print(
        f"[ok] {len(listed)} events: {len(new)} new, {len(changed)} updated, "
        f"{len(gone)} deleted"
    )


def _keep_going(db: Session, event: Event) -> None:
    """Who goes to a meeting every time chose its title, so a date about to get another one is added for them by itself."""
    db.execute(
        insert(UserSavedEvent)
        .from_select(
            ["user_id", "event_id"],
            select(GoingTitle.user_id, literal(event.id, BigInteger)).where(
                GoingTitle.org_id == event.org_id, GoingTitle.title == event.title
            ),
        )
        .on_conflict_do_nothing()
    )
