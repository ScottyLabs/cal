"""Gets a page whose link someone gave us, without letting it into our own network or take all of our memory."""

import ipaddress
import socket
import time
from typing import NamedTuple
from urllib.parse import urljoin

import urllib3
from requests.certs import where
from urllib3.exceptions import HTTPError, LocationParseError, TimeoutError
from urllib3.util import Timeout, parse_url

MAX_REDIRECTS = 5
MAX_BYTES = 8_000_000
# For all of it, in seconds.
PATIENCE = 30
HEADERS = {
    "User-Agent": "cmucal/1.0 (+https://cmucal.com)",
    "Accept-Encoding": "gzip, deflate",
}


class Unreachable(Exception):
    pass


class TooSlow(Unreachable):
    pass


class TooLarge(Unreachable):
    pass


class Page(NamedTuple):
    url: str
    status: int
    content_type: str
    text: str


def get_public(url: str) -> Page:
    """Follows redirects. Any answer of the site is a Page, also a refusal."""
    deadline = time.monotonic() + PATIENCE
    for _ in range(MAX_REDIRECTS):
        try:
            response = _ask(url, deadline)
            try:
                if target := response.get_redirect_location():
                    url = urljoin(url, target)
                    continue
                return _read(url, response, deadline)
            finally:
                response.close()
        except TimeoutError:
            raise TooSlow from None
        except (HTTPError, OSError, ValueError):
            raise Unreachable from None
    raise Unreachable


def _address_of(host: str, port: int) -> str:
    if port not in (80, 443):
        raise Unreachable
    addresses = [found[4][0] for found in socket.getaddrinfo(host, port)]
    if not addresses or not all(ipaddress.ip_address(a).is_global for a in addresses):
        raise Unreachable
    return str(addresses[0])


def _ask(url: str, deadline: float) -> urllib3.BaseHTTPResponse:
    """Connects to the address that was checked. Asked again for the connection, a name could lead elsewhere."""
    link = parse_url(url)
    if link.scheme not in ("http", "https") or not link.host or link.auth:
        raise LocationParseError(url)
    host = link.host.strip("[]")
    port = link.port or (443 if link.scheme == "https" else 80)
    address = _address_of(host, port)
    timeout = Timeout(total=max(0.1, deadline - time.monotonic()))
    pool: urllib3.HTTPConnectionPool
    if link.scheme == "https":
        pool = urllib3.HTTPSConnectionPool(
            address,
            port,
            timeout=timeout,
            cert_reqs="CERT_REQUIRED",
            ca_certs=where(),
            server_hostname=host,
            assert_hostname=host,
        )
    else:
        # Some calendars are only there without encryption, and what they say is public.
        # nosemgrep: python.lang.security.audit.network.http-not-https-connection.http-not-https-connection
        pool = urllib3.HTTPConnectionPool(address, port, timeout=timeout)
    return pool.urlopen(
        "GET",
        link.request_uri,
        headers={**HEADERS, "Host": link.netloc or host},
        redirect=False,
        retries=False,
        preload_content=False,
    )


def _read(url: str, response: urllib3.BaseHTTPResponse, deadline: float) -> Page:
    parts, size = [], 0
    # As much as there is, so that a site that sends a byte at a time is noticed.
    while part := response.read1(65536, decode_content=True):
        parts.append(part)
        size += len(part)
        if size > MAX_BYTES:
            raise TooLarge
        if time.monotonic() > deadline:
            raise TooSlow
    content_type = (response.headers.get("Content-Type") or "").lower()
    # What is not UTF-8 is a few characters of a name, which is no reason to refuse it all.
    text = b"".join(parts).decode("utf-8", errors="replace")
    return Page(url, response.status, content_type, text)
