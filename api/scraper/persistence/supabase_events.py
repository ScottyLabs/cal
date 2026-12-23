from collections import defaultdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from dateutil.parser import isoparse

from scraper.helpers.event import clean_row_for_insert
from scraper.persistence.supabase_writer import chunked

# Supabase returns at most 1000 rows per request.
PAGE_SIZE = 1000


def insert_events(db, events):
    """
    Returns:
        {event_identity: event_id}
    """

    identity_by_row = []
    rows = []

    for e in events:
        identity_by_row.append(e["_identity"])
        rows.append(
            clean_row_for_insert({k: v for k, v in e.items() if k != "_identity"})
        )

    event_id_by_identity = {}

    for batch, id_batch in zip(chunked(rows, 200), chunked(identity_by_row, 200)):
        res = (
            db.table("events")
            .upsert(
                batch,
                on_conflict="org_id,title,semester,start_datetime,end_datetime,location",
                returning="representation",
            )
            .execute()
        )

        for row, identity in zip(res.data, id_batch):
            event_id_by_identity[identity] = row["id"]

    # print(f"Inserted/updated {len(event_id_by_identity)} events")
    return event_id_by_identity


def match_existing_events(events, existing) -> dict:
    """Return {event identity: existing row} for the events that are already stored.

    A row is the same section if its title matches. Rows whose dates, times and
    place all match are paired first, then rows with the same local times and
    place, then any row left for that section, so a corrected semester date or a
    moved class updates its row and keeps the saves that point at it.
    """

    def local_times(start, end, tz):
        return tuple(
            (isoparse(v) if isinstance(v, str) else v).astimezone(ZoneInfo(tz))
            for v in (start, end)
        )

    def keys(row):
        start, end = local_times(
            row["start_datetime"], row["end_datetime"], row["event_timezone"]
        )
        title = row["title"]
        times = (start.time(), end.time(), row["location"])
        return (title, start.date(), *times), (title, *times), (title,)

    matched = {}
    unused = {row["id"]: (row, keys(row)) for row in existing}
    for level in range(3):
        by_key = defaultdict(list)
        for row, row_keys in unused.values():
            by_key[row_keys[level]].append(row)
        for event in events:
            rows = by_key[keys(event)[level]]
            if event["_identity"] not in matched and rows:
                row = rows.pop(0)
                matched[event["_identity"]] = row
                del unused[row["id"]]
    return matched


def sync_semester_events(
    db, events, semester: str, source_url: str, *, max_deleted: int | None = None
) -> dict:
    """Make the stored events of one source and semester equal to `events`:
    update the ones that exist, insert the new ones, delete the ones that are
    gone. Returns {event_identity: event_id}.

    Raises before writing if more than max_deleted stored events would be
    deleted, since that means the feed was incomplete. The default is a fifth of
    them, but at least 25.
    """
    existing = []
    while True:
        page = (
            db.table("events")
            .select("id, title, start_datetime, end_datetime, event_timezone, location")
            .eq("source_url", source_url)
            .eq("semester", semester)
            .order("id")
            .range(len(existing), len(existing) + PAGE_SIZE - 1)
            .execute()
            .data
        )
        existing += page
        if len(page) < PAGE_SIZE:
            break

    matched = match_existing_events(events, existing)
    kept = {row["id"] for row in matched.values()}
    stale = [row for row in existing if row["id"] not in kept]
    if max_deleted is None:
        max_deleted = max(25, len(existing) // 5)
    if len(stale) > max_deleted:
        raise RuntimeError(
            f"{len(stale)} of the {len(existing)} stored {semester} events are "
            "missing from this feed; refusing to delete them"
        )

    for batch in chunked([row["id"] for row in stale], 200):
        db.table("events").delete().in_("id", batch).execute()
    updates = [
        clean_row_for_insert(
            {
                **{k: v for k, v in e.items() if k != "_identity"},
                "id": matched[e["_identity"]]["id"],
            }
        )
        for e in events
        if e["_identity"] in matched
    ]
    for batch in chunked(updates, 200):
        db.table("events").upsert(batch, on_conflict="id").execute()
    new = [e for e in events if e["_identity"] not in matched]
    print(f"[ok] {len(updates)} events updated, {len(new)} new, {len(stale)} deleted")
    for row in stale:
        print(f"   deleted {row['title']} ({row['location']})")
    return {
        **{identity: row["id"] for identity, row in matched.items()},
        **insert_events(db, new),
    }


def delete_unlisted_future_events(db, source_url_prefix: str, agent_run_id: int):
    """Delete future events from a source that this run did not upsert.

    Each run upserts its events with its own agent_run_id, so an event of the
    source still carrying an older run ID was not in this run's feed:
    cancelled, removed, or changed (a new title, time or place upserts a new
    row). Past events are kept. Rows not written by a scraper have a NULL
    agent_run_id, which the neq filter never matches. Occurrences, tags and
    saves cascade, so a short but successful feed must not wipe the source:
    if more than a fifth of its future events would go, nothing is deleted.
    Returns the deleted rows.
    """
    now = datetime.now(timezone.utc).isoformat()
    future = (
        db.table("events")
        .select("id, agent_run_id")
        .like("source_url", f"{source_url_prefix}%")
        .gt("start_datetime", now)
        .execute()
        .data
    )
    stale = [
        row["id"]
        for row in future
        if row["agent_run_id"] is not None and row["agent_run_id"] != agent_run_id
    ]
    if len(stale) > max(25, len(future) // 5):
        print(
            f"   warning: {len(stale)} of {len(future)} future events are missing "
            "from this feed; skipping deletion in case the feed was incomplete"
        )
        return []
    deleted = []
    for batch in chunked(stale, 200):
        deleted += db.table("events").delete().in_("id", batch).execute().data
    return deleted
