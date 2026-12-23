# scraper/scripts/repair_course_orgs.py
"""Merge duplicate course orgs and refile classes under the right category.

    python -m scraper.scripts.repair_course_orgs [--apply]

Older SOC exports created a new org whenever a course title changed. This moves
everything the extra orgs hold (events, categories, admins, schedules, calendar
sources) to the org the course points at, then deletes them. It also applies
the exporter's Lectures/Recitations rule to every stored SOC event and drops the
SOC categories left empty.

Runs in one transaction on SUPABASE_DB_URL and rolls it back unless --apply is
given. A second run changes nothing.
"""

import argparse
import os
import sys

from sqlalchemy import create_engine, text

from app.env import load_env
from scraper.transforms.soc_events import (
    SOC_SOURCE_URL,
    is_lecture_section,
    section_category,
)

# {label: SQL}, run in order; the row counts are printed.
STEPS = {
    # Every deleted category or org looks up its rows in these tables. Built before the updates: Postgres cannot use an index over rows this transaction already changed.
    "indexes for the deletes": text("""
        CREATE INDEX repair_occ_category ON event_occurrences (category_id);
        CREATE INDEX repair_occ_org ON event_occurrences (org_id);
        CREATE INDEX repair_events_category ON events (category_id)
    """),
    "duplicate course orgs": text("""
        CREATE TEMP TABLE dup ON COMMIT DROP AS
        SELECT o.id AS old_id, c.org_id AS new_id
        FROM organizations o
        JOIN courses c
          ON c.course_number = replace(split_part(o.name, ' ', 1), '-', '')
        WHERE o.type = 'COURSE' AND o.id <> c.org_id
    """),
    "categories to merge": text("""
        CREATE TEMP TABLE cat ON COMMIT DROP AS
        SELECT id AS old_id, keep_id FROM (
            SELECT c.id, first_value(c.id) OVER (
                PARTITION BY coalesce(dup.new_id, c.org_id), c.name
                ORDER BY dup.old_id IS NOT NULL, c.id
            ) AS keep_id
            FROM categories c LEFT JOIN dup ON dup.old_id = c.org_id
            WHERE coalesce(dup.new_id, c.org_id) IN (SELECT new_id FROM dup)
        ) x WHERE id <> keep_id
    """),
    "events stored in both orgs": text("""
        CREATE TEMP TABLE ev ON COMMIT DROP AS
        SELECT id AS old_id, keep_id FROM (
            SELECT e.id, first_value(e.id) OVER (
                PARTITION BY coalesce(dup.new_id, e.org_id), e.title, e.semester,
                    e.start_datetime, e.end_datetime, e.location
                ORDER BY dup.old_id IS NOT NULL, e.id
            ) AS keep_id
            FROM events e LEFT JOIN dup ON dup.old_id = e.org_id
            WHERE coalesce(dup.new_id, e.org_id) IN (SELECT new_id FROM dup)
        ) x WHERE id <> keep_id
    """),
    "saves moved to the kept event": text("""
        UPDATE user_saved_events s SET event_id = ev.keep_id FROM ev
        WHERE s.event_id = ev.old_id AND NOT EXISTS (
            SELECT 1 FROM user_saved_events t JOIN ev f ON f.keep_id = ev.keep_id
            WHERE t.user_id = s.user_id
              AND (t.event_id = ev.keep_id
                   OR (t.event_id = f.old_id AND f.old_id < ev.old_id))
        )
    """),
    "tags moved to the kept event": text("""
        INSERT INTO event_tags (event_id, tag_id)
        SELECT DISTINCT ev.keep_id, t.tag_id
        FROM event_tags t JOIN ev ON ev.old_id = t.event_id
        ON CONFLICT DO NOTHING
    """),
    "double events deleted": text("DELETE FROM events USING ev WHERE id = ev.old_id"),
    "events in a merged category": text("""
        UPDATE events SET category_id = cat.keep_id FROM cat
        WHERE category_id = cat.old_id
    """),
    "calendar sources in a merged category": text("""
        UPDATE calendar_sources SET category_id = cat.keep_id FROM cat
        WHERE category_id = cat.old_id
    """),
    "admins scoped to a merged category": text("""
        UPDATE admins SET category_id = cat.keep_id FROM cat
        WHERE category_id = cat.old_id
    """),
    "events moved": text("""
        UPDATE events SET org_id = dup.new_id FROM dup WHERE org_id = dup.old_id
    """),
    "calendar sources moved": text("""
        UPDATE calendar_sources SET org_id = dup.new_id FROM dup
        WHERE org_id = dup.old_id
    """),
    "categories moved": text("""
        UPDATE categories SET org_id = dup.new_id FROM dup
        WHERE org_id = dup.old_id AND id NOT IN (SELECT old_id FROM cat)
    """),
    "admins moved": text("""
        INSERT INTO admins (user_id, org_id, role, category_id, created_at)
        SELECT DISTINCT ON (a.user_id, dup.new_id)
            a.user_id, dup.new_id, a.role, a.category_id, a.created_at
        FROM admins a JOIN dup ON dup.old_id = a.org_id
        ORDER BY a.user_id, dup.new_id, a.category_id NULLS FIRST
        ON CONFLICT DO NOTHING
    """),
    "schedule entries moved": text("""
        INSERT INTO schedule_orgs (schedule_id, org_id, created_at)
        SELECT s.schedule_id, dup.new_id, min(s.created_at)
        FROM schedule_orgs s JOIN dup ON dup.old_id = s.org_id
        GROUP BY 1, 2
        ON CONFLICT DO NOTHING
    """),
    "missing categories created": text("""
        INSERT INTO categories (org_id, name)
        SELECT DISTINCT e.org_id, w.name
        FROM unnest(CAST(:ids AS bigint[]), CAST(:names AS text[])) AS w (id, name)
        JOIN events e USING (id)
        WHERE NOT EXISTS (
            SELECT 1 FROM categories c WHERE c.org_id = e.org_id AND c.name = w.name
        )
    """),
    "events moved to the right category": text("""
        UPDATE events e SET category_id = c.id
        FROM unnest(CAST(:ids AS bigint[]), CAST(:names AS text[])) AS w (id, name),
            categories c
        WHERE e.id = w.id AND c.org_id = e.org_id AND c.name = w.name
          AND e.category_id <> c.id
    """),
    "occurrences following their event": text("""
        UPDATE event_occurrences o SET org_id = e.org_id, category_id = e.category_id
        FROM events e
        WHERE e.id = o.event_id
          AND (o.org_id <> e.org_id OR o.category_id <> e.category_id)
    """),
    "merged categories deleted": text(
        "DELETE FROM categories USING cat WHERE id = cat.old_id"
    ),
    "duplicate orgs deleted": text("""
        DELETE FROM organizations USING dup WHERE id = dup.old_id
    """),
    "empty SOC categories deleted": text("""
        DELETE FROM categories c USING organizations o
        WHERE o.id = c.org_id AND o.type = 'COURSE'
          AND c.name IN ('Lectures', 'Recitations', 'Lecture and Recitations')
          AND NOT EXISTS (SELECT 1 FROM events WHERE category_id = c.id)
          AND NOT EXISTS (SELECT 1 FROM admins WHERE category_id = c.id)
          AND NOT EXISTS (SELECT 1 FROM calendar_sources WHERE category_id = c.id)
    """),
    "indexes dropped": text("""
        DROP INDEX repair_occ_category, repair_occ_org, repair_events_category
    """),
}


def soc_event_categories(conn) -> dict:
    """{event id: category name} for every stored SOC event."""
    rows = conn.execute(
        text(
            "SELECT id, title, semester, location FROM events WHERE source_url = :url"
        ),
        {"url": SOC_SOURCE_URL},
    ).all()
    # A title is "<course number> <section>".
    keys = [(r.id, *r.title.split(" ", 1), r.semester, r.location) for r in rows]
    with_lecture = {
        (num, semester, location)
        for _, num, section, semester, location in keys
        if is_lecture_section(section)
    }
    return {
        id: section_category(section, (num, semester, location) in with_lecture)
        for id, num, section, semester, location in keys
    }


def repair(conn) -> None:
    categories = soc_event_categories(conn)
    params = {"ids": list(categories), "names": list(categories.values())}
    for label, sql in STEPS.items():
        print(f"{conn.execute(sql, params).rowcount:>8} {label}", flush=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="Commit the changes")
    args = parser.parse_args(argv)
    load_env()

    engine = create_engine(os.environ["SUPABASE_DB_URL"])
    with engine.connect() as conn:
        # Supabase cancels a statement after two minutes by default.
        conn.execute(text("SET LOCAL statement_timeout = '10min'"))
        repair(conn)
        if args.apply:
            conn.commit()
            print("Committed.")
        else:
            conn.rollback()
            print("Dry run: rolled back. Pass --apply to commit.")


if __name__ == "__main__":
    sys.exit(main())
