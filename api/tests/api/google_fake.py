"""Google's OAuth and Calendar endpoints, faked at the HTTP layer."""

import json
import re
from email import message_from_string
from typing import Any
from urllib.parse import parse_qsl, unquote

import httplib2
import requests

SITE = "https://cmucal.test"
CALENDAR_API = "https://www.googleapis.com/calendar/v3"
BATCH_API = "https://www.googleapis.com/batch/calendar/v3"


def _merge(old, new):
    """What a patch does: null deletes, objects are merged and the rest is replaced."""
    merged = dict(old)
    for key, value in new.items():
        if value is None:
            merged.pop(key, None)
        elif isinstance(value, dict):
            merged[key] = _merge(merged.get(key, {}), value)
        else:
            merged[key] = value
    return merged


def _error(code, reason):
    return code, {"error": {"code": code, "message": reason}}


class FakeGoogle:
    def __init__(self):
        self.calendars = {}  # calendar id -> {event id: event body}
        self.grant_alive = True
        self.granted_scopes = None  # None: whatever was asked for
        self.requests = []
        self.batch_quotas = []  # how many writes the next batches may do, then no limit
        self._writes_left = None
        self.is_cut_off = False  # Google does a batch, but its answer never arrives
        self._ids = 0

    def _new_id(self, kind):
        self._ids += 1
        return f"{kind}{self._ids}"

    @property
    def events(self):
        return [e for events in self.calendars.values() for e in events.values()]

    # requests: token exchange, refresh, revoke
    def oauth(self, _session, method, url, data=None, **_kwargs):
        self.requests.append(url)
        if isinstance(data, (str, bytes)):
            data = dict(parse_qsl(data.decode() if isinstance(data, bytes) else data))
        status, body = self._oauth(url, data)
        resp = requests.Response()
        resp.status_code = status
        resp._content = json.dumps(body).encode()
        resp.headers["Content-Type"] = "application/json"
        resp.request = requests.Request(method, url).prepare()
        return resp

    def _oauth(self, url, data):
        if url.endswith("/revoke"):
            self.grant_alive = False
            return 200, {}
        if data["grant_type"] == "refresh_token" and not self.grant_alive:
            return 400, {"error": "invalid_grant"}
        token = {
            "access_token": self._new_id("access"),
            "expires_in": 3599,
            "token_type": "Bearer",
        }
        if data["grant_type"] == "authorization_code":
            self.grant_alive = True
            token["refresh_token"] = "refresh"
            if self.granted_scopes:
                token["scope"] = self.granted_scopes
        return 200, token

    # httplib2: the Calendar API
    def calendar(self, _http, uri, method="GET", body=None, headers=None, **_kwargs):
        if uri == BATCH_API:
            return self._batch(body, (headers or {})["content-type"])
        self.requests.append(uri)
        status, result = self._answer(method, uri, body)
        headers = {"status": str(status), "content-type": "application/json"}
        return httplib2.Response(headers), json.dumps(result).encode()

    def _batch(self, body, content_type):
        parts: Any = message_from_string(f"content-type: {content_type}\n\n{body}")
        answers = ""
        self._writes_left = self.batch_quotas.pop(0) if self.batch_quotas else None
        for part in parts.get_payload():
            request_line, request = part.get_payload().split("\n", 1)
            method, path, _ = request_line.split(" ")
            uri = f"https://www.googleapis.com{path}"
            self.requests.append(uri)
            status, result = self._answer(
                method, uri, message_from_string(request).get_payload()
            )
            answers += (
                "--answer\r\nContent-Type: application/http\r\n"
                f"Content-ID: {part['Content-ID'].replace('<', '<response-')}\r\n\r\n"
                f"HTTP/1.1 {status} Status\r\nContent-Type: application/json\r\n\r\n"
                f"{json.dumps(result)}\r\n"
            )
        if self.is_cut_off:
            raise TimeoutError
        headers = {"status": "200", "content-type": "multipart/mixed; boundary=answer"}
        return httplib2.Response(headers), f"{answers}--answer--".encode()

    def _answer(self, method, uri, body):
        assert uri.startswith(CALENDAR_API), uri
        path = uri.removeprefix(CALENDAR_API).split("?")[0]
        if path == "/users/me/calendarList":
            return 200, {"items": [{"id": id_} for id_ in ["primary", *self.calendars]]}
        return self._calendar(
            method, path.removeprefix("/calendars"), json.loads(body or "null")
        )

    def _calendar(self, method, path, body):
        if method == "POST" and path == "":
            calendar_id = self._new_id("calendar")
            self.calendars[calendar_id] = {}
            return 200, {"id": calendar_id}
        if method == "DELETE" and path.count("/") == 1:
            self.calendars.pop(unquote(path[1:]))
            return 204, {}
        match = re.fullmatch(r"/([^/]+)/events(?:/([^/]+))?", path)
        assert match, path
        calendar_id, event_id = match.groups()
        events = self.calendars.get(unquote(calendar_id))
        if events is None:
            return _error(404, "Not Found")
        if method == "GET":
            return 200, {"items": list(events.values())}
        if self._writes_left == 0:
            return _error(403, "Rate Limit Exceeded")
        if self._writes_left:
            self._writes_left -= 1
        if method != "POST" and event_id not in events:
            return _error(410, "Resource has been deleted")
        if method == "DELETE":
            del events[event_id]
            return 204, {}
        event_id = event_id or self._new_id("event")
        event = _merge(events.get(event_id, {"id": event_id}), body)
        for time in (event["start"], event["end"]):
            if ("date" in time) == ("dateTime" in time):
                return _error(400, "Invalid start or end time")
        events[event_id] = event
        return 200, event
