import json

import pytest
import sentry_sdk

from app.sentry import get_sentry_dsn, init_sentry

DSN = "https://abc@o1.ingest.sentry.io/2"


@pytest.fixture
def init_calls(monkeypatch):
    calls = []
    monkeypatch.setattr(sentry_sdk, "init", lambda **kwargs: calls.append(kwargs))
    return calls


@pytest.mark.parametrize(
    "value", [DSN, json.dumps({"cdn": "https://js.example", "public": DSN})]
)
def test_reads_a_plain_or_object_dsn(monkeypatch, init_calls, value):
    monkeypatch.setenv("SENTRY_DSN", value)
    init_sentry("production")
    assert init_calls[0]["dsn"] == DSN


@pytest.mark.parametrize("value", ["", None])
def test_stays_off_without_a_dsn(monkeypatch, init_calls, value):
    if value is None:
        monkeypatch.delenv("SENTRY_DSN", raising=False)
    else:
        monkeypatch.setenv("SENTRY_DSN", value)
    assert get_sentry_dsn() is None
    init_sentry("production")
    assert init_calls == []


@pytest.mark.parametrize("value", ["not a dsn", "{broken"])
def test_a_bad_dsn_does_not_stop_startup(monkeypatch, caplog, value):
    monkeypatch.setenv("SENTRY_DSN", value)
    init_sentry("production")
    assert "not a valid DSN" in caplog.text
    assert value not in caplog.text
