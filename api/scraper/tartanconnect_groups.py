"""The groups on the public list of TartanConnect, which become clubs and campus groups."""

import logging
import re
from html import unescape

from bs4 import BeautifulSoup, Tag
from sqlalchemy.orm import Session

from app.models.models import Admin, Organization
from app.models.picture import is_uploaded

log = logging.getLogger(__name__)

BASE_URL = "https://tartanconnect.cmu.edu"
NO_LOGO = "/images/listing-default.png"

# The kinds of group that students run, and the category each one has by definition. The other kinds are offices and programs.
CLUB_KINDS = {
    "Student Government Recognized Organizations": None,
    "Student Governance": None,
    "Fraternity & Sorority Chapters": "Greek-lettered",
    "Tepper Graduate Organizations": "Grad-focused",
}

# The types of the orgs that TartanConnect groups become.
HOST_TYPES = ("CLUB", "GROUP")

# Groups that have a new name since their events were imported.
RENAMED = {
    "68266": "SPIRIT",
    "71404": "Cin\xe9, Cr\xeapes & Copains",
}

_MISSION_ID = re.compile(r"^club_(\d+)$")
_PRIVATE = r"zoom\.us|meet\.google|teams\.microsoft|passcode|password|\S+@\S+\.\w+"
_PRIVATE_ASIDE = re.compile(rf"\s*\([^()]*(?:{_PRIVATE})[^()]*\)", re.IGNORECASE)
_PRIVATE_SENTENCE = re.compile(_PRIVATE, re.IGNORECASE)
# Some missions were pasted with a break after every 80 or so characters.
_WRAPPED = re.compile(r"(?<=[^\n]{55}[^\s.!?:;])\n(?=[a-z])")


def group_url(group_id: str) -> str:
    """The public page of one group, where people join it."""
    return f"{BASE_URL}/club_signup?club_id={group_id}"


def _in(item: Tag, selector: str) -> Tag:
    found = item.select_one(selector)
    if not found:
        raise RuntimeError(f"A group on the list has no {selector}")
    return found


def parse_groups(html: str) -> list[dict]:
    """Every group on the public list, once. The officers it names are left out."""
    groups = {}
    for item in BeautifulSoup(html, "html.parser").select("li.list-group-item"):
        mission = item.find("p", id=_MISSION_ID)
        if not mission:  # the table header
            continue
        group_id = str(mission["id"]).removeprefix("club_")
        # "Tepper Graduate Organizations - Social, Educational"
        label = " ".join(_in(item, "p.grey-element").text.split())
        kind, _, categories = label.partition(" - ")
        logo = str(_in(item, ".media-left img")["src"])
        if mission.strong:  # the word "Mission"
            mission.strong.decompose()
        groups[group_id] = {
            "id": group_id,
            "name": " ".join(_in(item, "h2").text.split()),
            "kind": kind,
            "categories": [c.strip() for c in categories.split(",") if c.strip()],
            "mission": mission.decode_contents(),
            "website": str(_in(item, "a[aria-label=Website]")["href"]).strip(),
            "logo": None if logo == NO_LOGO else BASE_URL + logo,
        }
    if not groups:
        raise RuntimeError("There are no groups on the list")
    return list(groups.values())


def fix_encoding(text: str) -> str:
    """TartanConnect stores some text as UTF-8 read as Windows-1252."""
    try:
        return text.encode("cp1252").decode()
    except UnicodeError:
        return text


def clean_name(name: str) -> str:
    return re.sub(r'^"([^"]*)"$', r"\1", fix_encoding(name))


def clean_mission(html: str) -> str | None:
    """The mission as plain text with its paragraphs, without meeting links and email addresses."""
    text = re.sub(r"<br\s*/?>|</p>|</li>", "\n", re.sub(r"\s+", " ", unescape(html)))
    text = unescape(re.sub(r"</?[a-z][^>]*>", "", text)).replace("\xa0", " ")
    lines = []
    for line in fix_encoding(text).split("\n"):
        sentences = re.split(r"(?<=[.!?])\s+", _PRIVATE_ASIDE.sub("", line.strip()))
        lines.append(" ".join(s for s in sentences if not _PRIVATE_SENTENCE.search(s)))
    text = _WRAPPED.sub(" ", "\n".join(" ".join(line.split()) for line in lines))
    return re.sub(r"\n{3,}", "\n\n", text).strip() or None


def name_key(name: str) -> str:
    return "".join(filter(str.isalnum, fix_encoding(name).casefold()))


def build_group_orgs(groups: list[dict]) -> dict[str, dict]:
    """{group id: org}. Of groups with the same name only one is kept, the one that says more."""
    orgs = {}
    names = set()
    for group in sorted(groups, key=lambda g: (not g["mission"].strip(), g["name"])):
        name = clean_name(group["name"])
        if name_key(name) in names:
            continue
        names.add(name_key(name))
        orgs[group["id"]] = build_org(group, name)
    return orgs


def build_org(group: dict, name: str) -> dict:
    tags = group["categories"]
    description = clean_mission(group["mission"])
    # The Tepper list also has mailing lists such as "MBA Part-Time", which say nothing about themselves.
    is_club = group["kind"] in CLUB_KINDS and (
        group["kind"] != "Tepper Graduate Organizations" or bool(tags or description)
    )
    own_tag = CLUB_KINDS[group["kind"]] if is_club else None
    if own_tag and own_tag not in tags:
        tags = [*tags, own_tag]
    website = group["website"]
    return {
        "name": name,
        "type": "CLUB" if is_club else "GROUP",
        "tags": tags,
        "description": description,
        "website": None if website.startswith(BASE_URL) else website,
        "join_url": group_url(group["id"]),
        "logo_url": group["logo"],
    }


def match_orgs(names: dict[str, str], orgs: list[tuple]) -> dict[str, int]:
    """{group id: org id} for the groups that have an org, each a different one.

    `names` is {group id: name} and `orgs` has (id, name, join_url) of each. An org that was imported before has the group's id in its join_url. The others came from events and match by name: the same one first, then any spelling of it.
    """
    matched = {}
    for group_key, org_key in (
        (group_url, lambda name, url: url),
        (names.get, lambda name, url: name),
        (lambda group_id: name_key(names[group_id]), lambda name, url: name_key(name)),
        (
            lambda group_id: group_id in RENAMED and name_key(RENAMED[group_id]),
            lambda name, url: name_key(name),
        ),
    ):
        taken = set(matched.values())
        free = {}
        for org_id, name, url in orgs:
            if org_id not in taken:
                free.setdefault(org_key(name, url), org_id)
        for group_id in names:
            if group_id not in matched and group_key(group_id) in free:
                matched[group_id] = free.pop(group_key(group_id))
    return matched


def save_groups(db: Session, groups: list[dict]) -> None:
    """Groups that students run become clubs, the others campus groups.

    An org that exists is updated in place, so its followers and events stay. One with an admin belongs to its managers: only what they left empty is filled in, and the logo is kept up to date until they upload another. Nothing is ever deleted.
    """
    group_orgs = build_group_orgs(groups)
    for group in groups:
        if group["id"] not in group_orgs:
            log.info("Skipped, another group has this name: %s", group["name"])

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
                and not (field == "logo_url" and is_uploaded(org.logo_url))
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
                log.info("New %s: %s", changed["type"], changed["name"])
            elif changed:
                updated += 1
                log.info("Updated %s: %s", org.name, ", ".join(changed))
                if "name" in changed:
                    taken.remove(org.name)
                for field, value in changed.items():
                    setattr(org, field, value)
            if "name" in changed:
                taken.add(changed["name"])
                db.flush()
    db.flush()

    for group_id in todo:
        log.info("Skipped, another org has this name: %s", group_orgs[group_id]["name"])
    log.info(
        "%s groups: %s new, %s updated, %s skipped",
        len(group_orgs),
        new,
        updated,
        len(todo),
    )
