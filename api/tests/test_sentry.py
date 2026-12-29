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


def test_stays_off_without_a_dsn(monkeypatch, init_calls):
    monkeypatch.setenv("SENTRY_DSN", "")
    assert get_sentry_dsn() is None
    init_sentry("production")
    assert init_calls == []


@pytest.mark.parametrize("value", ["not a dsn", "{broken"])
def test_a_bad_dsn_does_not_stop_startup(monkeypatch, caplog, value):
    monkeypatch.setenv("SENTRY_DSN", value)
    init_sentry("production")
    assert "not a valid DSN" in caplog.text
    assert value not in caplog.text


def test_a_report_does_not_say_who_or_what(monkeypatch, init_calls):
    monkeypatch.setenv("SENTRY_DSN", DSN)
    init_sentry("production")
    text = "(UniqueViolation) duplicate key\nDETAIL:  Key (email)=(amy@cmu.edu) exists."
    request = {"method": "GET", "url": "https://x/api/plans/SECRET?key=1", "data": "Hi"}
    event = {"exception": {"values": [{"value": text}]}, "request": request}
    assert init_calls[0]["before_send"](event, None) == {
        "exception": {"values": [{"value": "(UniqueViolation) duplicate key\n"}]},
        "request": {"method": "GET", "url": "https://x/api/plans/***"},
    }
