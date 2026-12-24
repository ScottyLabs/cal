# scraper/scripts/export_tartanconnect_groups.py
"""Import every TartanConnect group with its mission, categories and links.

    python -m scraper.scripts.export_tartanconnect_groups [--dry-run] [--page FILE]

Groups that students run become clubs, the others campus groups. An org that
exists is updated in place, so its followers and events stay. An org with an
admin belongs to its managers: only what they left empty is filled in. Nothing
is ever deleted.

Runs in one transaction on SUPABASE_DB_URL. TARTANCONNECT_DRY_RUN=true is the
same as --dry-run, which prints the changes and rolls them back.
"""

import argparse
import os
import sys
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.env import load_env
from app.models.models import Admin, Organization
from scraper.monitors.career_club.tartanconnect import fetch_groups_page, parse_groups
from scraper.transforms.tartanconnect_groups import (
    HOST_TYPES,
    build_group_orgs,
    match_orgs,
)


def import_groups(db: Session, groups: list[dict]) -> None:
    group_orgs = build_group_orgs(groups)
    for group in groups:
        if group["id"] not in group_orgs:
            print(f"skipped, another group has this name: {group['name']}")

    stored = {
        org.id: org
        for org in db.query(Organization).filter(Organization.type.in_(HOST_TYPES))
    }
    managed = {org_id for (org_id,) in db.query(Admin.org_id).distinct()}
    matched = match_orgs(
        {group_id: fields["name"] for group_id, fields in group_orgs.items()},
        [(org.id, org.name, org.join_url) for org in stored.values()],
    )

    updated = 0
    for group_id, fields in group_orgs.items():
        if group_id not in matched:
            db.add(Organization(**fields))
            print(f"new {fields['type']}: {fields['name']}")
            continue
        org = stored[matched[group_id]]
        old_name = org.name
        changed = []
        for field, value in fields.items():
            current = getattr(org, field)
            theirs = org.id in managed and field != "type" and current
            if value and value != current and not theirs:
                setattr(org, field, value)
                changed.append(field)
        if changed:
            updated += 1
            print(f"updated {old_name}: {', '.join(changed)}")
    db.flush()

    for org_id in stored.keys() - set(matched.values()):
        print(f"not on TartanConnect, left as it is: {stored[org_id].name}")
    print(
        f"{len(group_orgs)} groups: {len(group_orgs) - len(matched)} new, "
        f"{updated} updated, {len(matched) - updated} unchanged"
    )


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--dry-run", action="store_true", help="Print the changes, write nothing"
    )
    parser.add_argument("--page", type=Path, help="Read a saved copy of the group list")
    args = parser.parse_args(argv)
    load_env()

    groups = parse_groups(args.page.read_text() if args.page else fetch_groups_page())
    if not groups:
        raise RuntimeError("Found 0 TartanConnect groups; refusing to continue")
    with Session(create_engine(os.environ["SUPABASE_DB_URL"])) as db:
        import_groups(db, groups)
        if args.dry_run or os.getenv("TARTANCONNECT_DRY_RUN", "").lower() == "true":
            db.rollback()
            print("Dry run: nothing was written.")
        else:
            db.commit()


if __name__ == "__main__":
    sys.exit(main())
