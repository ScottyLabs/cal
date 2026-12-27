"""How often someone may do what others hear of."""

# ruff: noqa: F401, F811

from datetime import timedelta
from itertools import count

import pytest

from app.models.limits import A_DAY, MESSAGES_FOR_AN_EVENT

from ..conftest import ALICE, BOB
from .test_hosting import api, at, edit, go, host, hosted
from .test_plans import DAY, make
from .test_signups import SOON, times


@pytest.fixture
def do(api, host, make, world):
    """Does it once, and takes it back where that can be done."""
    number = count()

    def event():
        added = host()
        api("DELETE", f"/events/{added.json.get('event_id', 0)}", BOB)
        return added

    def plan():
        added = make()
        api("DELETE", f"/plans/{added.json.get('token')}", BOB)
        return added

    def ask():
        path = f"/events/{host(org_id=world['org1']).json['event_id']}"
        asked = api("PUT", f"{path}/host", BOB, andrew_id="alice")
        api("DELETE", path, BOB)
        return asked

    def claim():
        name = f"Club {next(number)}"
        return api("POST", "/claims", BOB, name=name, kind="club", note="president")

    return {"event": event, "plan": plan, "host": ask, "claim": claim}


@pytest.mark.parametrize("kind", ["event", "plan", "host", "claim"])
def test_deleting_it_does_not_start_the_count_again(do, monkeypatch, kind):
    monkeypatch.setitem(A_DAY, kind, (3, "Enough."))
    codes = [do[kind]().status_code for _ in range(4)]
    assert [code < 300 for code in codes] == [True, True, True, False]
    assert codes[3] == 429


def test_a_time_that_is_chosen_is_one_of_the_own_events(do, make, api, monkeypatch):
    monkeypatch.setitem(A_DAY, "event", (1, "Enough."))
    do["event"]()
    start = at(DAY, 12).isoformat()
    path = f"/plans/{make().json['token']}/event"
    assert api("POST", path, BOB, start=start).status_code == 429


def test_guests_get_so_many_messages_whatever_they_come_with(api, hosted, go, edit):
    event_id = hosted(guest_list=True)
    go(ALICE, event_id, guest_list=True)
    path, day = f"/events/{event_id}", SOON.isoformat()

    def move(hour, **message):
        return edit(event_id, **times(at(SOON, hour)), **message).status_code

    for n in range(MESSAGES_FOR_AN_EVENT - 1):
        assert move(19 + n, message="Again") == 200
    guests = f"{path}/guests/message"
    assert api("POST", guests, BOB, day=day, message="Hi").status_code == 200
    assert api("POST", guests, BOB, day=day, message="Hi").status_code == 429
    assert move(8, message="Again") == 429
    assert api("DELETE", path, BOB, message="Bye").status_code == 429
    assert move(8) == 200
    assert api("DELETE", path, BOB).status_code == 204
