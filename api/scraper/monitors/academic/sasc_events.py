import requests

from scraper.monitors.base_scraper import BaseScraper

# https://www.cmu.edu/student-success/calendar.html shows this LiveWhale group's events.
# The group's iCal feed has no location, description or registration link.
FEED_URL = (
    "https://events.cmu.edu/live/json/events/group/Student%20Academic%20Success%20Center"
    "/response_fields/location,summary,custom_event_registration_url"
)
EVENT_URL_PREFIX = "https://events.cmu.edu/student-success/"


class SascEventsScraper(BaseScraper):
    def __init__(self, db):
        super().__init__(db, "SASC Events", "SASC")

    def scrape_data_only(self) -> list[dict]:
        """The upcoming events, as the feed gives them."""
        res = requests.get(FEED_URL, headers=self.headers, timeout=60)
        res.raise_for_status()
        return parse_feed(res.json())


def parse_feed(feed: dict) -> list[dict]:
    events = feed["data"]
    total = feed["meta"]["total_results"]
    if len(events) != total:
        raise RuntimeError(f"The SASC feed sent {len(events)} of {total} events")
    return [e for e in events if not e["is_canceled"]]
