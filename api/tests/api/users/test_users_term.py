import datetime

from tests.api.conftest import ALICE


def test_a_signed_in_user_gets_the_term_to_name_a_schedule_after(
    client, world, bearer, monkeypatch
):
    class Christmas(datetime.datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 12, 25, tzinfo=tz)

    monkeypatch.setattr("app.api.users.datetime", Christmas)

    assert client.get("/api/users/term").status_code == 401
    body = client.get("/api/users/term", headers=bearer(**ALICE)).get_json()
    assert body == {"name": "Spring 2027"}
