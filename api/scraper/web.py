"""How every source is read."""

import requests
from requests.adapters import HTTPAdapter
from urllib3.util import Retry

session = requests.Session()
session.headers["User-Agent"] = "cmucal-scraper/1.0 (+https://cmucal.com)"
session.mount(
    "https://",
    HTTPAdapter(
        max_retries=Retry(total=3, backoff_factor=2, status_forcelist=(502, 503, 504))
    ),
)


def fetch(url: str, **kwargs) -> requests.Response:
    response = session.get(url, timeout=(10, 120), **kwargs)
    response.raise_for_status()
    return response
