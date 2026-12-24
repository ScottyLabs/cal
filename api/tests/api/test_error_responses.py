"""Bad ids are routing 404s, and 500 bodies do not carry exception text."""

import requests

from tests.api.conftest import BOB


def test_non_numeric_event_id_is_404(client, world, bearer, mocker):
    lookup = mocker.patch("app.api.events.get_event_by_id")

    resp = client.get("/api/events/abc", headers=bearer(**BOB))

    assert resp.status_code == 404
    lookup.assert_not_called()


def test_500_body_hides_exception_text(client, world, bearer, mocker):
    mocker.patch(
        "app.api.events.get_event_by_id",
        side_effect=Exception('relation "events" does not exist'),
    )

    resp = client.get(f"/api/events/{world['ev1']}", headers=bearer(**BOB))

    assert resp.status_code == 500
    assert resp.get_json() == {"error": "Internal server error"}
    assert "relation" not in resp.get_data(as_text=True)


def test_failed_google_disconnect_is_502_without_exception_text(
    client, world, bearer, mocker
):
    mocker.patch(
        "requests.Session.request",
        side_effect=requests.ConnectionError("proxy.internal:3128 refused"),
    )
    with client.session_transaction() as session:
        session["credentials"] = {"token": "t", "refresh_token": "r"}

    resp = client.delete("/api/google/unauthorize", headers=bearer(**BOB))

    assert resp.status_code == 502
    assert resp.get_json() == {"error": "Could not disconnect Google"}
    with client.session_transaction() as session:
        assert "credentials" in session  # still connected, so it can be retried
