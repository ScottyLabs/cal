"""What is refused, and that the answer to a failure does not say what failed."""

import io

import pytest
import requests

from tests.api.conftest import BOB


def test_an_address_that_is_not_there(client, world, bearer):
    resp = client.get("/api/events/abc", headers=bearer(**BOB))

    assert resp.status_code == 404
    assert "error" in resp.get_json()


@pytest.mark.parametrize(
    "method, path, body",
    [
        ("GET", f"/organizations/{2**63}/summary", None),
        ("GET", "/pictures/1/%00", None),
        ("PUT", "/calendar/going", {"changes": [{"event_id": 2**63}]}),
        ("PUT", "/calendar/going", {"changes": [{}] * 101}),
        ("POST", "/feedback", {"message": "a\0b", "page": "/"}),
        (
            "POST",
            "/google/calendar/events/bulk?start=2027-01-23&end=2027-02-01",
            {"calendarIds": ["a"] * 101},
        ),
        ("POST", "/google/calendar/events/bulk", {"calendarIds": ["a"]}),
        ("POST", "/organizations/{org1}/people", {"emails": ["a@cmu.edu"] * 101}),
    ],
)
def test_what_does_not_fit_is_refused(client, world, bearer, method, path, body):
    path = "/api" + path.format(**world)
    resp = client.open(path, method=method, json=body, headers=bearer(**BOB))
    assert resp.status_code == 400


def test_a_body_without_a_length_has_a_limit_too(client, world, bearer):
    def send(path, size):
        return client.post(
            path,
            input_stream=io.BytesIO(b"0" * size),
            environ_overrides={"wsgi.input_terminated": True},
            headers=bearer(**BOB),
            content_type="application/json",
        )

    assert send("/api/feedback", 1_000_001).status_code == 413
    assert send("/api/flyers", 3 * 1024 * 1024 + 1).status_code == 413


def test_500_body_hides_exception_text(client, world, bearer, mocker):
    mocker.patch(
        "app.api.events.can_edit_event",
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
