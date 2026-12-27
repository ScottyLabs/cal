"""Who is in line for a spot follows from who holds the event. When that changes, nobody gets or loses a spot in silence."""

# ruff: noqa: F401, F811

import pytest

from app.models.models import Admin, User

from ..conftest import ALICE, BOB
from .test_emails import folder, post, read
from .test_hosting import api, go, host, hosted, page
from .test_signups import A, B, C, line, sign_up
from .test_two_hosts import clubs, together
from .test_updates import kinds, later, look


@pytest.fixture
def id_of(db):
    return lambda user: db.query(User.id).filter_by(email=user["email"]).scalar()


@pytest.mark.parametrize("why", ["account", "added", "approved", "cohost"])
def test_whoever_gets_a_spot_hears_of_it(
    api, clubs, hosted, sign_up, line, go, post, kinds, why
):
    event_id = hosted(org_id=clubs[0], guest_list=True, spots=1)
    leaves = ALICE if why == "cohost" else A
    assert go(leaves, event_id, guest_list=True).status_code == 204
    sign_up(event_id, B)
    post(later=True)
    if why == "account":
        answer = api("DELETE", "/me", A)
    elif why == "added":
        path = f"/organizations/{clubs[0]}/people"
        answer = api("POST", path, BOB, emails=[A["email"]])
    elif why == "approved":
        claim = api("POST", "/claims", A, org_id=clubs[0], note="Treasurer").json["id"]
        answer = api("POST", f"/claims/{claim}", BOB, approve=True)
    else:
        api("PUT", f"/events/{event_id}/host", BOB, org_id=clubs[1])
        answer = api("POST", f"/events/{event_id}/host", ALICE)
    assert answer.status_code < 300, answer.json
    assert line(event_id) == ([1], [])
    assert "in" in sum(kinds(B), [])
    assert "You're in: Board games" in [email["Subject"] for email in post(later=True)]


@pytest.mark.parametrize("why", ["removed", "cohost", "club"])
def test_whoever_stops_to_hold_it_is_last_in_line(
    db, api, clubs, hosted, sign_up, line, kinds, later, why, id_of
):
    api("GET", "/me", C)
    org = clubs[why != "removed"]
    db.add(Admin(user_id=id_of(C), org_id=org, role="admin"))
    db.commit()
    user = C if why == "removed" else BOB
    event_id = hosted(user=user, org_id=clubs[0], guest_list=True, spots=2)
    if why != "removed":
        api("PUT", f"/events/{event_id}/host", BOB, org_id=org)
        assert api("POST", f"/events/{event_id}/host", C).status_code == 204
    sign_up(event_id, A, B)
    if why == "removed":
        answer = api("DELETE", f"/organizations/{org}/people/{id_of(C)}", BOB)
    elif why == "cohost":
        answer = api("DELETE", f"/events/{event_id}/host", BOB)
    else:
        answer = api("DELETE", f"/organizations/{org}", C)
    assert answer.status_code == 204, answer.json
    later()
    assert line(event_id) == ([0, 1], [2])
    assert kinds(A) == kinds(B) == []
    assert kinds(C) == [["waiting"]]
