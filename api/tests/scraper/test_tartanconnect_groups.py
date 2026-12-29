import pathlib

import pytest

from app.models.models import Organization
from app.models.picture import copy_name
from scraper.tartanconnect_groups import (
    build_group_orgs,
    clean_mission,
    group_url,
    match_orgs,
    parse_groups,
    save_groups,
)

FIXTURES = pathlib.Path(__file__).parent / "fixtures"
BOARD_GAMES = "68038"
SPIRIT = "68266"
INTERFAITH = "71450"


@pytest.fixture(scope="module")
def groups():
    # A few groups of the real list from Dec 23 2026. People, addresses and meeting links are made up.
    html = (FIXTURES / "tartanconnect_groups.html").read_text()
    return parse_groups(html)


@pytest.fixture(scope="module")
def orgs(groups):
    return build_group_orgs(groups)


def test_a_group_becomes_an_org(orgs):
    org = orgs[BOARD_GAMES]
    description = org.pop("description")

    assert org == {
        "name": "CMU Board Game Club",
        "type": "CLUB",
        "tags": ["Gaming"],
        "website": "http://www.andrew.cmu.edu/user/gc00/",
        "join_url": "https://tartanconnect.cmu.edu/club_signup?club_id=68038",
        "logo_url": "https://tartanconnect.cmu.edu/upload/tepper/2022/s2_image_upload_4121136_Logojpg_729152246.jpeg",
    }
    assert description.startswith("CMU Board Game Club -- We play games. We provide")
    assert "directly above Entropy. We begin at 1:00 pm." in description
    org["description"] = description


def test_names_are_repaired_and_listed_once(groups, orgs):
    names = [org["name"] for org in orgs.values()]
    assert "Carnegie AI Safety Initiative" in names
    assert "Carnegie Mellon University \u5cb8\u97f5 Chinese Dance Club (ACDC)" in names
    # The page has this group twice, and two groups for this club, one of them empty.
    assert names.count("Students Using Data for Social-Good") == 1
    assert [name for name in names if name.startswith("Tepper A")] == [
        "Tepper A.I. Club"
    ]


def test_only_groups_that_students_run_are_clubs(orgs):
    assert {org["name"] for org in orgs.values() if org["type"] == "GROUP"} == {
        "Interfaith Leadership Development",  # a department
        "MBA Part-Time",  # a mailing list
    }


def test_the_kind_of_group_is_a_tag(orgs):
    tags = {org["name"]: org["tags"] for org in orgs.values()}
    assert tags["Delta Gamma"] == ["Greek-lettered"]
    assert tags["Tepper Wine Club"] == ["Social", "Grad-focused"]
    assert tags["Cine Crepes et Copains French Club"] == []


def test_the_picture_of_a_group_without_a_logo_is_not_one(orgs):
    assert orgs[INTERFAITH]["logo_url"] is None


def test_officers_are_not_kept(groups, orgs):
    assert "Pat Doe" not in str(groups)
    assert "Doe" not in str(orgs) and "@andrew" not in str(orgs)
    assert orgs[INTERFAITH]["description"].endswith("\n\nEnjoy the journey!")


@pytest.mark.parametrize(
    "html, text",
    [
        ("\n\t<br/>\n", None),
        ("One.<br/><br/><br/> <br/>Two &amp;\n\tthree.<br/>", "One.\n\nTwo & three."),
        ("&lt;p&gt;Escaped &lt;b&gt;markup&lt;/b&gt;&lt;/p&gt;", "Escaped markup"),
        ("Goals:<br/>- fold<br/>- paper", "Goals:\n- fold\n- paper"),
        (
            "This line was broken because it reached the width of the box<br/>it was in.",
            "This line was broken because it reached the width of the box it was in.",
        ),
        ("Meet us. Zoom: https://cmu.zoom.us/j/1?pwd=x Bring tea.", "Meet us."),
        ("Come by (Zoom passcode 123). Bring tea.", "Come by. Bring tea."),
        ("We row.<br/>Contact: rower@andrew.cmu.edu", "We row."),
        (
            'Join our <a href="https://discord.gg/x?a=1&amp;amp;b=2">Discord</a>. See <a href="https://www.row.org/">row.org</a><ul><li>All <b>levels</b></li><li>No fee</li></ul>',
            "Join our Discord (https://discord.gg/x?a=1&b=2). See https://www.row.org/\nAll levels\nNo fee",
        ),
        ("For 1 <b and b> 2 &amp; more.", "For 1 <b and b> 2 & more."),
    ],
)
def test_clean_mission(html, text):
    assert clean_mission(html) == text


def test_match_by_group_then_name_then_old_name():
    names = {
        "1": "Moved Club",
        "2": "Chess Club",
        SPIRIT: "SPIRIT: Black Student Union",
    }
    orgs = [
        (10, "Chess Club", group_url("1")),
        (11, "chess-club", None),
        (12, "SPIRIT", None),
        (13, "Test org", None),
    ]
    assert match_orgs(names, orgs) == {"1": 10, "2": 11, SPIRIT: 12}


def test_the_same_name_wins_over_another_spelling():
    names = {"1": "Board Game Club", "2": "BOARD-GAME CLUB"}
    orgs = [
        (10, "board game club", None),
        (11, "Board Game Club", None),
        (12, "Board-Game Club", group_url("2")),
    ]
    for order in (orgs, orgs[::-1]):
        assert match_orgs(names, order) == {"1": 11, "2": 12}
    assert match_orgs({"1": "Board Game Club"}, orgs[::2]) == {"1": 10}


@pytest.fixture
def stored(db):
    def get(name):
        return db.query(Organization).filter_by(name=name).one_or_none()

    return get


def test_import_keeps_the_orgs_that_exist(db, org_factory, groups, stored):
    spirit = org_factory(name="SPIRIT", type="CLUB")
    office = org_factory(name="Interfaith Leadership Development", type="CLUB")
    test_org = org_factory(name="Test org", type="CLUB")

    save_groups(db, groups)
    db.expire_all()

    assert (spirit.name, spirit.type) == ("SPIRIT: Black Student Union", "CLUB")
    assert spirit.join_url == group_url(SPIRIT)
    assert spirit.description.startswith("To serve as a haven")
    assert office.type == "GROUP"
    assert test_org.name == "Test org"
    assert stored("CMU Board Game Club").tags == ["Gaming"]


def group(id, name):
    return {
        "id": id,
        "name": name,
        "kind": "Student Governance",
        "categories": [],
        "mission": "We meet.",
        "website": "https://example.edu/",
        "logo": None,
    }


def test_clubs_that_differ_in_punctuation_stay_apart(db, org_factory):
    clubs = [
        org_factory(name=name, type="CLUB")
        for name in ("Board Game Club", "Board-Game Club")
    ]

    save_groups(db, [group("1", "Board Game Club")])

    assert [club.name for club in clubs] == ["Board Game Club", "Board-Game Club"]
    assert [club.join_url for club in clubs] == [group_url("1"), None]


def test_a_group_whose_name_is_taken_is_skipped(db, org_factory, stored, logs):
    sasc = org_factory(name="SASC", type="DEPARTMENT")
    renamed = org_factory(name="Old Name", type="CLUB")
    renamed.join_url = group_url("2")
    org_factory(name="15-122 Principles", type="COURSE")

    save_groups(
        db, [group("1", "SASC"), group("2", "15-122 Principles"), group("3", "Rowing")]
    )

    assert (sasc.type, sasc.description) == ("DEPARTMENT", None)
    assert (renamed.name, renamed.description) == ("Old Name", None)
    assert stored("Rowing").description == "We meet."
    assert "Skipped, another org has this name: SASC" in logs.text
    assert "Skipped, another org has this name: 15-122 Principles" in logs.text
    assert "3 groups: 1 new, 0 updated, 2 skipped" in logs.text


def test_a_club_takes_the_name_that_another_one_gives_up(db, org_factory):
    first, second = (
        org_factory(name="A", type="CLUB"),
        org_factory(name="B", type="CLUB"),
    )
    first.join_url, second.join_url = group_url("1"), group_url("2")
    db.flush()

    save_groups(db, [group("1", "B"), group("2", "C")])

    assert (first.name, second.name) == ("B", "C")


def test_importing_again_changes_nothing(db, groups, logs):
    save_groups(db, groups)
    before = db.query(Organization).count()

    save_groups(db, groups)

    assert db.query(Organization).count() == before
    assert "11 groups: 0 new, 0 updated, 0 skipped" in logs.text


def test_a_new_mission_replaces_the_old_one_unless_the_club_has_an_admin(
    db, org_factory, user_factory, admin_factory, groups
):
    theirs = org_factory(name="CMU Board Game Club", type="CLUB", description="Ours")
    theirs.logo_url = "https://tartanconnect.cmu.edu/upload/old.png"
    admin_factory(user=user_factory(), org=theirs)
    other = org_factory(name="Tepper Wine Club", type="CLUB", description="Old")

    save_groups(db, groups)
    db.expire_all()

    assert theirs.description == "Ours"
    assert theirs.tags == ["Gaming"]
    assert theirs.logo_url.endswith("_Logojpg_729152246.jpeg")

    # A copy of that one stays, but not one of another.
    listed = theirs.logo_url
    for source, is_kept in ((listed, True), ("https://old.test", False)):
        theirs.logo_url = copy = f"https://api.test/api/logos/2/{copy_name(source)}.png"
        save_groups(db, groups)
        assert theirs.logo_url == (copy if is_kept else listed)

    # Until they upload one.
    theirs.logo_url = own = "https://api.test/api/logos/2/x"
    save_groups(db, groups)
    assert theirs.logo_url == own
    assert other.description.startswith("The Tepper Wine Club exists")
