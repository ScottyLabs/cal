"""Who may call the data-changing and admin routes.

Every mutating route is listed here. Anonymous callers get 401 on all of them;
a signed-in user with no org role gets 403 on every org-scoped or global one.
"""

import pytest

from app.models.models import Admin, CalendarSource, Category, Event, Organization
from tests.api.conftest import ALICE, BOB, CAROL, SITE_ADMIN

LINK = {"url": "https://x/y.ics", "category_id": "{cat1}"}

# (method, path, json) with {placeholders} filled from the `world` ids.
MUTATING_ROUTES = [
    # events.py
    ("POST", "/api/events", {"org_id": "{org1}", "category_id": "{cat1}"}),
    ("DELETE", "/api/events/{ev1}", None),
    ("PATCH", "/api/events/{ev1}", {"title": "pwned"}),
    # calendar.py
    ("PUT", "/api/calendar/going", {"changes": []}),
    # google.py
    ("DELETE", "/api/google/unauthorize", None),
    ("POST", "/api/google/sync", {}),
    ("POST", "/api/google/calendar/events/bulk", {"calendarIds": []}),
    # organizations.py
    ("POST", "/api/organizations/{org1}/categories", {"name": "x"}),
    ("DELETE", "/api/organizations/{org1}/categories/{cat1}", None),
    ("DELETE", "/api/organizations/{org1}", None),
    # people.py
    ("POST", "/api/organizations/{org1}/people", {"emails": [ALICE["email"]]}),
    ("PATCH", "/api/organizations/{org1}/people/{carol}", {"role": "manager"}),
    ("DELETE", "/api/organizations/{org1}/people/{bob}", None),
    # calendars.py
    ("POST", "/api/organizations/{org1}/calendars", LINK),
    ("POST", "/api/organizations/{org1}/calendars/preview", LINK),
    ("PATCH", "/api/organizations/{org1}/calendars/{cs1}", {"active": False}),
    ("DELETE", "/api/organizations/{org1}/calendars/{cs1}", None),
    # schedules.py and me.py
    ("POST", "/api/schedules", {"name": "x"}),
    ("PATCH", "/api/schedules/1", {"name": "x"}),
    ("DELETE", "/api/schedules/1", None),
    ("POST", "/api/schedules/1/feed", None),
    ("DELETE", "/api/schedules/1/feed", None),
    ("PUT", "/api/schedules/1/organizations/1", None),
    ("DELETE", "/api/schedules/1/organizations/1", None),
    ("PUT", "/api/schedules/1/organizations/1/section", {"section": None}),
    ("POST", "/api/feedback", {"message": "x", "page": "/"}),
]

# Routes that need an org role or site admin, i.e. everything above about events and orgs.
PRIVILEGED_ROUTES = [
    r for r in MUTATING_ROUTES if r[1].startswith(("/api/events", "/api/organizations"))
] + [
    # Reads that expose other people's data or secret feed URLs.
    ("GET", "/api/organizations/{org1}/people", None),
    ("GET", "/api/organizations/{org1}/calendars", None),
    ("GET", "/api/organizations/{org1}/calendars/{cs1}", None),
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
        "sources": sorted((c.id, c.active) for c in db.query(CalendarSource).all()),
        "admins": sorted(
            (a.user_id, a.org_id, a.role, a.category_id) for a in db.query(Admin).all()
        ),
    }


@pytest.mark.parametrize("method, path, body", MUTATING_ROUTES)
def test_anonymous_gets_401(client, world, db, method, path, body):
    before = _snapshot(db)
    resp = _call(client, world, method, path, body)
    assert resp.status_code == 401, resp.get_json()
    assert _snapshot(db) == before


@pytest.mark.parametrize("method, path, body", MUTATING_ROUTES)
def test_clerk_header_and_body_ids_still_401(client, world, db, method, path, body):
    body = dict(body or {}, clerk_id="user_2abc", user_id=world["bob"])
    resp = _call(
        client, world, method, path, body, headers={"Clerk-User-Id": "user_2abc"}
    )
    assert resp.status_code == 401


@pytest.mark.parametrize("method, path, body", PRIVILEGED_ROUTES)
def test_user_without_a_role_gets_403(client, world, db, bearer, method, path, body):
    before = _snapshot(db)
    resp = _call(client, world, method, path, body, headers=bearer(**ALICE))
    assert resp.status_code == 403, (path, resp.status_code, resp.get_json())
    assert _snapshot(db) == before


# --- Org admins act on their own org only -------------------------------------


@pytest.mark.parametrize(
    "method, path, body",
    [
        ("DELETE", "/api/events/{ev2}", None),
        ("PATCH", "/api/events/{ev2}", {"title": "x"}),
        ("POST", "/api/organizations/{org2}/categories", {"name": "x"}),
        ("DELETE", "/api/organizations/{org2}", None),
        ("PATCH", "/api/organizations/{org2}/calendars/{cs2}", {"active": False}),
        ("GET", "/api/organizations/{org2}/calendars", None),
        ("POST", "/api/organizations/{org2}/people", {"emails": [ALICE["email"]]}),
        # An org1 calendar addressed through org2's path.
        ("DELETE", "/api/organizations/{org2}/calendars/{cs1}", None),
        ("POST", "/api/events", {"org_id": "{org2}", "category_id": "{cat2}"}),
    ],
)
def test_org_admin_cannot_reach_other_orgs(
    client, world, db, bearer, method, path, body
):
    before = _snapshot(db)
    resp = _call(client, world, method, path, body, headers=bearer(**BOB))
    assert resp.status_code in (403, 404), (path, resp.status_code)
    assert _snapshot(db) == before


def test_org_admin_can_manage_own_org(client, world, db, bearer):
    h = bearer(**BOB)
    for method, path, body, status in (
        ("PATCH", "/api/events/{ev1}", {"title": "Renamed"}, 200),
        ("PATCH", "/api/organizations/{org1}/calendars/{cs1}", {"active": False}, 200),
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
    assert db.get(CalendarSource, world["cs1"]).active is False
    assert db.query(Admin).filter_by(user_id=world["alice"], org_id=world["org1"]).one()


def test_patch_cannot_move_an_event_to_another_org(client, world, db, bearer):
    resp = _call(
        client,
        world,
        "PATCH",
        "/api/events/{ev1}",
        {"org_id": "{org2}", "title": "t"},
        bearer(**BOB),
    )
    assert resp.status_code == 200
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
        ("POST", "/api/organizations/{org1}/categories", {"name": "x"}),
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
