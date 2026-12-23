"""Google's OAuth and Calendar endpoints, faked at the HTTP layer."""

import json
import re
from urllib.parse import parse_qsl, unquote

import httplib2
import requests

SITE = "https://cmucal.test"
CALENDAR_API = "https://www.googleapis.com/calendar/v3/calendars"


class FakeGoogle:
    def __init__(self):
        self.calendars = {}  # calendar id -> {event id: event body}
        self.grant_alive = True
        self.granted_scopes = None  # None: whatever was asked for
        self.requests = []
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
    def calendar(self, _http, uri, method="GET", body=None, **_kwargs):
        self.requests.append(uri)
        assert uri.startswith(CALENDAR_API), uri
        path = uri.removeprefix(CALENDAR_API).split("?")[0]
        status, result = self._calendar(method, path, json.loads(body or "null"))
        headers = {"status": str(status), "content-type": "application/json"}
        return httplib2.Response(headers), json.dumps(result).encode()

    def _calendar(self, method, path, body):
        if method == "POST" and path == "":
            calendar_id = self._new_id("calendar")
            self.calendars[calendar_id] = {}
            return 200, {"id": calendar_id}
        calendar_id, event_id = re.fullmatch(
            r"/([^/]+)(?:/events(?:/([^/]+))?)?", path
        ).groups()
        events = self.calendars.get(unquote(calendar_id))
        if events is None:
            return 404, {"error": {"code": 404, "message": "Not Found"}}
        if method == "GET":
            return 200, {"id": calendar_id}
        if method == "POST":
            event = {**body, "id": self._new_id("event")}
            events[event["id"]] = event
            return 200, event
        if events.pop(event_id, None) is None:
            return 410, {"error": {"code": 410, "message": "Resource deleted"}}
        return 204, {}
