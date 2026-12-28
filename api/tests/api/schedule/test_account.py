"""Deleting an account."""

# ruff: noqa: F401, F811

from sqlalchemy import select

from app.models.models import Admin, SyncedEvent, User
from app.services.db import Base

from ...pictures import jpeg
from ..conftest import ALICE, BOB, CAROL
from .test_emails import folder, post, read
from .test_google import connect
from .test_hosting import api, at, edit, go, host, hosted, page, upload
from .test_plans import DAY, make
from .test_signups import SOON, times
from .test_updates import kinds, look

DAVE = {
    "sub": "sub-dave",
    "email": "dsecret@andrew.cmu.edu",
    "given_name": "Dave",
    "family_name": "Secretname",
}


def test_nothing_is_left_of_someone_who_deletes_their_account(
    db, world, client, google, api, hosted, go, edit, make, post, kinds, bearer, upload
):
    """Their name, their address and what they wrote are in no table, and whoever counted on them hears of it."""
    api("GET", "/me", DAVE)
    dave = db.query(User).filter_by(oidc_sub="sub-dave").one()
    db.add(Admin(user_id=dave.id, org_id=world["org1"], role="admin"))
    # Added by their Andrew ID, before we knew that it is them.
    dave.email = "dave.secretname@cmu.edu"
    db.add(User(email=DAVE["email"]))
    db.commit()

    own = hosted(user=DAVE, title="Dinner", guest_list=True)
    canceled = hosted(user=DAVE, title="Lunch")
    clubs = hosted(org_id=world["org1"], title="Gala", guest_list=True)
    together = hosted(org_id=world["org1"], title="Ball")
    for event_id in (own, canceled):
        upload(event_id, DAVE, jpeg(text=b"Secretname"))
    for event_id in (own, canceled, clubs, together):
        go(ALICE, event_id, guest_list=True)
    for event_id in (clubs, together):
        api("PUT", f"/events/{event_id}/host", BOB, andrew_id="dsecret")
        api("POST", f"/events/{event_id}/host", DAVE)
    asked = hosted(user=CAROL, title="Picnic")
    api("PUT", f"/events/{asked}/host", CAROL, andrew_id="dsecret")
    api("PUT", f"/events/{own}/host", DAVE, org_id=world["org2"])

    said = {"message": "Secretname says hi", "can_reply": True}
    path = f"/events/{clubs}/guests/message"
    assert api("POST", path, DAVE, day=SOON.isoformat(), **said).status_code == 200
    edit(clubs, DAVE, **times(at(SOON, 20)), message="The kitchen is busy")
    api("DELETE", f"/events/{canceled}", DAVE, message="Secretname is sick")
    api("DELETE", f"/events/{together}", BOB)
    api("POST", "/claims", DAVE, org_id=world["org2"], note="Secretname")
    api("POST", "/feedback", DAVE, message="Secretname", page="/")
    path = f"/plans/{make(DAVE).json['token']}"
    api("PUT", f"{path}/answer", ALICE, busy={})
    path = f"/plans/{make(BOB).json['token']}"
    api("PUT", f"{path}/answer", DAVE, busy={DAY.isoformat(): [[540, 600]]})
    post(later=True)

    connect(client)
    google.calendars = {"ours": {}}
    dave.calendar_id = "ours"
    db.add(SyncedEvent(local_event_id="1", google_event_id="1", start="", user=dave))
    db.commit()
    token = bearer(**DAVE)
    assert client.delete("/api/me", headers=token).status_code == 204

    assert google.calendars == {} and not google.grant_alive
    db.expire_all()
    for table in Base.metadata.sorted_tables:
        for row in db.execute(select(table)):
            for word in ("secretname", "dsecret", "sub-dave"):
                assert word not in str(row).lower(), table.name
    assert ["canceled"] in kinds(ALICE)

    # A device where they are still signed in does not bring them back, but signing in does.
    assert client.get("/api/me", headers=token).status_code == 401
    assert db.query(User).filter_by(oidc_sub="sub-dave").count() == 0
    again = {**token, "X-Just-Signed-In": "1"}
    assert client.get("/api/me", headers=again).status_code == 200
    assert client.get("/api/me", headers=token).status_code == 200


def test_an_account_stays_while_google_does_not_answer(
    db, world, client, google, bearer, monkeypatch
):
    """Without it nobody could get to the calendar that we made there."""
    connect(client)
    db.get(User, world["alice"]).calendar_id = "ours"
    db.commit()
    monkeypatch.setattr(google, "calendar", lambda *_, **__: 1 / 0)
    assert client.delete("/api/me", headers=bearer(**ALICE)).status_code == 502
    assert client.get("/api/me", headers=bearer(**ALICE)).status_code == 200
