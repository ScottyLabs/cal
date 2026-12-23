from datetime import datetime

import bs4

from app.utils.date import infer_semester_from_datetime
from scraper.helpers.event import event_identity
from scraper.helpers.timezone import DEFAULT_TZ
from scraper.monitors.academic.sasc_schedule import text_lines


def build_events(feed_events, org_id, category_id, agent_run_id):
    """One-time ACADEMIC events, one per distinct event identity."""
    events = {}
    for e in feed_events:
        title = _text(e["title"])
        start = datetime.fromisoformat(e["date_iso"])
        end = datetime.fromisoformat(e["date2_iso"] or e["date_iso"])
        location = _text(e["location"])
        if not location:
            location = "Virtual" if e["is_online"] else "See event page"
        semester = infer_semester_from_datetime(start)
        identity = event_identity(org_id, title, semester, start, end, location)

        description = _text(e["summary"])
        # Left out of the feed when the event has none.
        if register := e.get("custom_event_registration_url"):
            description = f"{description}\n\nRegister: {register}".strip()

        events[identity] = {
            "org_id": org_id,
            "title": title,
            "semester": semester,
            "start_datetime": start,
            "end_datetime": end,
            "location": location,
            "is_all_day": bool(e["is_all_day"]),
            "event_timezone": str(DEFAULT_TZ),
            "category_id": category_id,
            "agent_run_id": agent_run_id,
            "description": description or None,
            "event_type": "ACADEMIC",
            "source_url": e["url"],
            "_identity": identity,  # runtime-only
        }

    return list(events.values())


def _text(html) -> str:
    return "\n".join(text_lines(bs4.BeautifulSoup(html or "", "html.parser")))
