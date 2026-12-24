# scraper/scripts/export_tartanconnect_groups.py
"""Import every TartanConnect group with its mission, categories, links and logo.

    python -m scraper.scripts.export_tartanconnect_groups [--dry-run] [--page FILE]

Groups that students run become clubs, the others campus groups. An org that
exists is updated in place, so its followers and events stay. An org with an
admin belongs to its managers: only what they left empty is filled in, and the
logo is kept up to date. A group whose name another org has is skipped. Nothing is ever deleted.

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
        for org in db.query(Organization)
        .filter(Organization.type.in_(HOST_TYPES))
        .order_by(Organization.id)
    }
    managed = {org_id for (org_id,) in db.query(Admin.org_id).distinct()}
    matched = match_orgs(
        {group_id: fields["name"] for group_id, fields in group_orgs.items()},
        [(org.id, org.name, org.join_url) for org in stored.values()],
    )

    changes = {}
    for group_id, fields in group_orgs.items():
        org = stored.get(matched.get(group_id))
        changes[group_id] = {
            field: value
            for field, value in fields.items()
            if org is None
            or (
                value
                and value != getattr(org, field)
                and not (
                    org.id in managed
                    and field not in ("type", "logo_url")
                    and getattr(org, field)
                )
            )
        }

    taken = {name for (name,) in db.query(Organization.unique_name)}
    new = updated = 0
    todo = list(group_orgs)
    # A name can be free only after another org gives it up, so go on until none is.
    while ready := [g for g in todo if changes[g].get("name") not in taken]:
        for group_id in ready:
            todo.remove(group_id)
            changed = changes[group_id]
            org = stored.get(matched.get(group_id))
            if org is None:
                db.add(Organization(**changed))
                new += 1
                print(f"new {changed['type']}: {changed['name']}")
            elif changed:
                updated += 1
                print(f"updated {org.name}: {', '.join(changed)}")
                if "name" in changed:
                    taken.remove(org.name)
                for field, value in changed.items():
                    setattr(org, field, value)
            if "name" in changed:
                taken.add(changed["name"])
                db.flush()
    db.flush()

    for group_id in todo:
        print(f"skipped, another org has this name: {group_orgs[group_id]['name']}")
    for org_id in stored.keys() - set(matched.values()):
        print(f"not on TartanConnect, left as it is: {stored[org_id].name}")
    print(
        f"{len(group_orgs)} groups: {new} new, {updated} updated, "
        f"{len(group_orgs) - new - updated - len(todo)} unchanged, {len(todo)} skipped"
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
