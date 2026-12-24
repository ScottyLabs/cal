from dateutil.parser import isoparse

from scraper.helpers.event import clean_row_for_insert
from scraper.persistence.supabase_writer import chunked


def _has_moved(old: dict, new: dict) -> bool:
    """Whether the stored rule `old` is for other days or another time than `new`."""
    start = new["start_datetime"]
    old_start = isoparse(old["start_datetime"]).astimezone(start.tzinfo)
    return set(old["by_day"]) != set(new["by_day"]) or old_start.time() != start.time()


def replace_recurrence_rules(db, rrules, event_id_by_identity):
    """Replace the rule and EXDATEs of each event. A rule may carry "_exdates",
    datetimes that must equal the occurrence start they cancel. An event that
    moved to other days or another time loses its room, which was for the old ones."""
    rows = []
    exdates_by_event = {}
    rule_by_event = {}

    for r in rrules:
        identity = r["_identity"]

        if identity not in event_id_by_identity:
            raise RuntimeError(f"ORPHAN RRULE: {identity}")

        (
            _org_id,
            _title,
            _semester,
            start_dt,
            _end_dt,
            _location,
        ) = identity

        event_id = event_id_by_identity[identity]
        rule_by_event[event_id] = r

        row = {
            **r,
            "event_id": event_id,
        }

        row.pop("_identity")
        exdates_by_event[event_id] = row.pop("_exdates", [])

        rows.append(clean_row_for_insert(row))

    for batch in chunked(list(rule_by_event), 200):
        deleted = db.table("recurrence_rules").delete().in_("event_id", batch).execute()
        moved = [
            old["event_id"]
            for old in deleted.data
            if _has_moved(old, rule_by_event[old["event_id"]])
        ]
        if moved:
            db.table("events").update({"room": None}).in_("id", moved).execute()

    exdate_rows = []
    for batch in chunked(rows, 500):
        inserted = db.table("recurrence_rules").insert(batch).execute().data
        exdate_rows += [
            {"rrule_id": rule["id"], "exdate": exdate.isoformat()}
            for rule in inserted
            for exdate in exdates_by_event[rule["event_id"]]
        ]
    for batch in chunked(exdate_rows, 500):
        db.table("recurrence_exdates").insert(batch).execute()
