import pytest

from app.models.models import Event
from app.services import ical


@pytest.fixture
def link(db, calendar_source_factory, category_factory, org_factory):
    """Links a calendar with this text, or reads a linked one again. Returns its events by UID."""
    source = None

    def link(text):
        nonlocal source
        if not source:
            org = org_factory(name="Origami Club", type="CLUB")
            category = category_factory(org_id=org.id)
            source = calendar_source_factory(org=org, category=category)
        ical.save(db, source, ical.read(text))
        db.expire_all()
        events = db.query(Event).filter_by(calendar_source_id=source.id)
        return {event.ical_uid: event for event in events}

    return link
