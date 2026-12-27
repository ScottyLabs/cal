import gzip
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
from urllib3 import HTTPConnectionPool

from app.services import public_page
from app.services.public_page import TooLarge, TooSlow, Unreachable, get_public


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/a.ics",
        "http://[::1]/a.ics",
        "http://10.0.0.5/a.ics",
        "http://1.1.1.1:22/",
        "http://169.254.169.254/latest/meta-data",
        # Two readers of links do not agree on the host of these.
        "http://127.0.0.1:8080\\@example.com/",
        "http://example.com@127.0.0.1/",
        "file:///etc/passwd",
        "not a link",
    ],
)
def test_a_link_cannot_reach_our_own_network(monkeypatch, url):
    # An address of our network may not answer either, so asking it is what has to fail.
    monkeypatch.setattr(HTTPConnectionPool, "urlopen", lambda *_, **__: pytest.fail())
    with pytest.raises(Unreachable):
        get_public(url)


@pytest.fixture
def site(monkeypatch):
    """A site of the outside world, which for the test is this computer. {path: (status, headers, body)}"""
    pages, asked = {}, []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            asked.append((self.headers["Host"], self.path))
            status, headers, body = pages[self.path]
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value)
            self.end_headers()
            try:
                for part in [body] if isinstance(body, bytes) else body:
                    self.wfile.write(part)
                    time.sleep(0 if isinstance(body, bytes) else 0.05)
            except OSError:
                pass

        def log_message(self, format, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
    real = public_page._address_of
    monkeypatch.setattr(
        public_page,
        "_address_of",
        lambda host, port: "127.0.0.1" if host == "club.test" else real(host, port),
    )
    yield pages, asked, f"http://club.test:{server.server_port}"
    server.shutdown()


def test_it_asks_the_address_that_was_checked_for_the_right_site(site):
    pages, asked, url = site
    pages["/a.ics?x=1"] = (200, {"Content-Type": "text/Calendar"}, "F\u00eate".encode())
    page = get_public(f"{url}/a.ics?x=1")
    assert (page.status, page.content_type, page.text) == (
        200,
        "text/calendar",
        "F\u00eate",
    )
    assert asked == [(url.removeprefix("http://"), "/a.ics?x=1")]


def test_it_follows_a_redirect_but_not_into_our_network(site):
    pages, _, url = site
    pages["/moved"] = (302, {"Location": "/a.ics"}, b"")
    pages["/a.ics"] = (404, {}, b"")
    assert get_public(f"{url}/moved").status == 404
    pages["/"] = (200, {}, b"secret")
    pages["/inside"] = (302, {"Location": url.replace("club.test", "127.0.0.1")}, b"")
    with pytest.raises(Unreachable):
        get_public(f"{url}/inside")
    pages["/round"] = (302, {"Location": "/round"}, b"")
    with pytest.raises(Unreachable):
        get_public(f"{url}/round")


def test_it_stops_at_its_limits(site, monkeypatch):
    pages, _, url = site
    small = gzip.compress(b"0" * 20_000_000)
    pages["/bomb"] = (200, {"Content-Encoding": "gzip"}, small)
    with pytest.raises(TooLarge):
        get_public(f"{url}/bomb")
    pages["/a.ics"] = (200, {}, b"x")
    monkeypatch.setattr(public_page, "PATIENCE", -1)
    with pytest.raises(TooSlow):
        get_public(f"{url}/a.ics")


def test_a_site_that_sends_a_byte_at_a_time(site, monkeypatch):
    pages, _, url = site
    pages["/drip"] = (200, {}, [b"x"] * 60)
    monkeypatch.setattr(public_page, "PATIENCE", 0.1)
    began = time.monotonic()
    with pytest.raises(TooSlow):
        get_public(f"{url}/drip")
    assert time.monotonic() - began < 1.5
