"""Who may call which route: anyone, everyone who is signed in, or the people who run a host."""

import re

import pytest

from app.models.models import Admin, CalendarSource, Category, Event, Organization
from scraper.tartanconnect_groups import BASE_URL
from tests.api.conftest import ALICE, BOB, CAROL, SITE_ADMIN

LINK = {"url": "https://x/y.ics", "category_id": "{cat1}"}

# Everything else needs a token.
PUBLIC = {
    "/",
    "/test_db",
    "/api/health",
    "/api/academic-dates",
    "/api/calendar/campus",
    "/api/clubs",
    "/api/courses",
    "/api/courses/<number>",
    "/api/courses/names",
    "/api/emails/unsubscribe/<token>",
    "/api/events/<int:event_id>/calendar.ics",
    "/api/events/<int:event_id>/door",
    "/api/events/<int:event_id>/page",
    "/api/events/campus",
    "/api/events/crowds",
    "/api/events/next",
    "/api/feeds/<token>.ics",
    "/api/google/session",
    "/api/google/authorize",
    "/api/google/oauth/callback",
    "/api/logos/<int:org_id>/<secret>",
    "/api/organizations/<int:org_id>/summary",
    "/api/pictures/<int:event_id>/<picture>",
    "/api/places",
    "/api/plans/<token>",
    "/api/search",
    "/api/walks",
}

# (method, path, json) with {placeholders} filled from the `world` ids.
PRIVILEGED_ROUTES = [
    ("POST", "/api/events", {"org_id": "{org1}", "category_id": "{cat1}"}),
    ("GET", "/api/events/{ev1}", None),
    ("DELETE", "/api/events/{ev1}", None),
    ("PATCH", "/api/events/{ev1}", {"title": "pwned"}),
    ("PUT", "/api/events/{ev1}/picture", None),
    ("PUT", "/api/events/{ev1}/host", {"org_id": "{org1}"}),
    ("DELETE", "/api/events/{ev1}/picture", None),
    ("GET", "/api/events/{ev1}/guests", None),
    ("GET", "/api/events/{ev1}/door", None),
    ("PUT", "/api/events/{ev1}/guests/{alice}/here", None),
    ("DELETE", "/api/events/{ev1}/guests/{alice}/here", None),
    ("PATCH", "/api/organizations/{org1}", {}),
    ("PUT", "/api/organizations/{org1}/logo", None),
    ("DELETE", "/api/organizations/{org1}", None),
    ("GET", "/api/organizations/{org1}/people", None),
    ("POST", "/api/organizations/{org1}/people", {"emails": [ALICE["email"]]}),
    ("PATCH", "/api/organizations/{org1}/people/{carol}", {"role": "manager"}),
    ("DELETE", "/api/organizations/{org1}/people/{bob}", None),
    ("GET", "/api/organizations/{org1}/calendars", None),
    ("POST", "/api/organizations/{org1}/calendars", LINK),
    ("POST", "/api/organizations/{org1}/calendars/preview", LINK),
    ("GET", "/api/organizations/{org1}/calendars/{cs1}", None),
    ("DELETE", "/api/organizations/{org1}/calendars/{cs1}", None),
    ("GET", "/api/organizations/{org1}/free-times?start=2027-01-31&minutes=60", None),
    ("GET", "/api/feedback", None),
]


def _fill(value, world):
    if isinstance(value, str):
        # "{org1}" alone is the number itself.
        whole = value[1:-1]
        return world[whole] if whole in world else value.format(**world)
    if isinstance(value, list):
        return [_fill(v, world) for v in value]
    if isinstance(value, dict):
        return {k: _fill(v, world) for k, v in value.items()}
    return value


def _call(client, world, method, path, body, headers=None):
    return client.open(
        _fill(path, world),
        method=method,
        json=_fill(body, world) if body is not None else None,
        headers=headers or {},
    )


def _snapshot(db):
    db.expire_all()
    return {
        "orgs": db.query(Organization).count(),
        "categories": db.query(Category).count(),
        "events": sorted((e.id, e.title) for e in db.query(Event).all()),
        "sources": sorted(c.id for c in db.query(CalendarSource).all()),
        "admins": sorted(
            (a.user_id, a.org_id, a.role, a.category_id) for a in db.query(Admin).all()
        ),
    }


def test_every_route_but_the_public_ones_needs_a_token(auth_app, client):
    open_to_all = {
        rule.rule
        for rule in auth_app.url_map.iter_rules()
        for method in rule.methods - {"HEAD", "OPTIONS"}
        if client.open(
            re.sub("<int:.*?>", "1", rule.rule),
            method=method,
            json={"user_id": 1},
            headers={"Clerk-User-Id": "user_2abc"},
        ).status_code
        != 401
    }
    assert open_to_all == PUBLIC


def _answers(client, world, routes, headers):
    return {
        (method, path): _call(client, world, method, path, body, headers).status_code
        for method, path, body in routes
    }


def test_user_without_a_role_gets_403(client, world, db, bearer):
    db.get(Event, world["ev1"]).guest_list = True
    db.commit()
    before = _snapshot(db)
    answers = _answers(client, world, PRIVILEGED_ROUTES, bearer(**ALICE))
    assert answers == dict.fromkeys(answers, 403)
    assert _snapshot(db) == before


# --- Org admins act on their own org only -------------------------------------


def test_org_admin_cannot_reach_other_orgs(client, world, db, bearer):
    """The same requests to the other club. Its calendar is not one that Bob can name."""
    before = _snapshot(db)
    others = {
        "org1": world["org2"],
        "cat1": world["cat2"],
        "ev1": world["ev2"],
        "cs1": world["cs2"],
    }
    headers = bearer(**BOB)
    answers = _answers(client, {**world, **others}, PRIVILEGED_ROUTES, headers)
    assert answers == dict.fromkeys(answers, 403)
    # An org1 calendar addressed through org2's path.
    path = "/api/organizations/{org2}/calendars/{cs1}"
    assert _call(client, world, "DELETE", path, None, headers).status_code == 404
    assert _snapshot(db) == before


def test_org_admin_can_manage_own_org(client, world, db, bearer):
    h = bearer(**BOB)
    for method, path, body, status in (
        ("PATCH", "/api/events/{ev1}", {"title": "Renamed"}, 200),
        ("GET", "/api/organizations/{org1}/people", None, 200),
        (
            "POST",
            "/api/organizations/{org1}/people",
            {"emails": [ALICE["email"]], "role": "manager"},
            201,
        ),
        ("DELETE", "/api/events/{ev1}", None, 204),
    ):
        response = _call(client, world, method, path, body, h)
        assert response.status_code == status, (path, response.get_json())
    db.expire_all()
    assert db.get(Event, world["ev1"]) is None
    assert db.query(Admin).filter_by(user_id=world["alice"], org_id=world["org1"]).one()


@pytest.mark.parametrize(
    ("user", "to"),
    [
        # Nobody gives it to a host that they do not run, with a category of their own either.
        (BOB, {"org_id": "{org2}", "title": "t"}),
        (BOB, {"org_id": "{org2}", "category_id": "{cat1}"}),
        # A site admin edits every event and speaks for no host.
        (SITE_ADMIN, {"org_id": None}),
    ],
)
def test_patch_cannot_move_an_event_to_another_org(client, world, db, bearer, user, to):
    path = "/api/events/{ev1}"
    resp = _call(client, world, "PATCH", path, to, bearer(**user))
    assert resp.status_code in (400, 403)
    db.expire_all()
    assert db.get(Event, world["ev1"]).org_id == world["org1"]

    resp = _call(
        client,
        world,
        "PATCH",
        "/api/events/{ev1}",
        {"category_id": "{cat2}"},
        bearer(**BOB),
    )
    assert resp.status_code == 400


# --- Category-scoped admins ---------------------------------------------------


def test_scoped_admin_limited_to_their_category(client, world, db, bearer):
    h = bearer(**CAROL)
    ok = _call(
        client,
        world,
        "PATCH",
        "/api/events/{ev1}",
        {"title": "ok"},
        h,
    )
    assert ok.status_code == 200

    before = _snapshot(db)
    for method, path, body in [
        ("PATCH", "/api/events/{ev1b}", {"title": "x"}),
        ("DELETE", "/api/events/{ev1b}", None),
        ("PATCH", "/api/events/{ev1}", {"category_id": "{cat1b}"}),
        # Org-wide actions, including widening her own scope.
        (
            "PATCH",
            "/api/organizations/{org1}/people/{carol}",
            {"category_id": None, "role": "manager"},
        ),
        ("DELETE", "/api/organizations/{org1}", None),
    ]:
        resp = _call(client, world, method, path, body, h)
        assert resp.status_code == 403, (path, resp.status_code)
    assert _snapshot(db) == before


# --- Site admins ------------------------------------------------


def test_site_admin_can_change_any_org(client, world, db, bearer):
    h = bearer(**SITE_ADMIN)
    for method, path, body, status in (
        ("POST", "/api/organizations/{org2}/people", {"emails": [ALICE["email"]]}, 201),
        ("DELETE", "/api/events/{ev2}", None, 204),
    ):
        assert _call(client, world, method, path, body, h).status_code == status
    db.expire_all()
    assert db.get(Event, world["ev2"]) is None


@pytest.mark.parametrize("about", [{"type": "COURSE"}, {"join_url": BASE_URL}])
def test_only_a_site_admin_deletes_what_is_imported(client, world, db, bearer, about):
    org = db.get(Organization, world["org1"])
    for name, value in about.items():
        setattr(org, name, value)
    db.commit()
    path = f"/api/organizations/{org.id}"
    assert client.delete(path, headers=bearer(**BOB)).status_code == 403
    assert client.delete(path, headers=bearer(**SITE_ADMIN)).status_code == 204


def test_group_claim_must_match_exactly(client, world, bearer):
    h = bearer(**dict(SITE_ADMIN, groups=("/projects/cal", "/projects/cal/admins-x")))
    resp = _call(client, world, "DELETE", "/api/events/{ev2}", None, h)
    assert resp.status_code == 403


def test_a_manager_edits_events_but_not_who_runs_the_page(client, world, bearer, db):
    bob = db.get(Admin, (world["bob"], world["org1"]))
    bob.role = "manager"
    db.commit()
    org, who = f"/api/organizations/{world['org1']}", {"headers": bearer(**BOB)}
    event = f"/api/events/{world['ev1']}"
    assert client.patch(event, json={"title": "Chess"}, **who).status_code == 200
    themselves = f"{org}/people/{world['bob']}"
    assert client.patch(themselves, json={"role": "admin"}, **who).status_code == 403
    others = f"{org}/people/{world['carol']}"
    assert client.delete(others, **who).status_code == 403
    assert client.delete(org, **who).status_code == 403
    assert client.get("/api/claims", **who).get_json() == []
