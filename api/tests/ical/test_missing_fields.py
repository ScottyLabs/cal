from app.models.models import EventOccurrence
from app.services.ical import import_ical_feed_using_helpers

# The second date was moved to another hour, and has no room or description of its own.
FEED = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Test//EN
BEGIN:VEVENT
UID:gbm
DTSTART:20270115T230000Z
DTEND:20270116T000000Z
RRULE:FREQ=WEEKLY;COUNT=2
SUMMARY:GBM
DESCRIPTION:Bring a friend
LOCATION:DH 1212
END:VEVENT
BEGIN:VEVENT
UID:gbm
RECURRENCE-ID:20270122T230000Z
DTSTART:20270123T000000Z
DTEND:20270123T010000Z
END:VEVENT
END:VCALENDAR
"""


def test_a_changed_date_without_a_room(
    db, org_factory, category_factory, user_factory, calendar_source_factory
):
    org = org_factory()
    category = category_factory(org_id=org.id)
    source = calendar_source_factory(org=org, category=category)

    result = import_ical_feed_using_helpers(
        db_session=db,
        ical_text_or_url=FEED,
        calendar_source_id=source.id,
        org_id=org.id,
        category_id=category.id,
        user_id=user_factory().id,
    )

    dates = (
        db.query(EventOccurrence)
        .filter_by(event_id=result["event_ids"][0])
        .order_by(EventOccurrence.start_datetime)
    )
    assert [(d.title, d.description, d.location) for d in dates] == [
        ("GBM", "Bring a friend", "DH 1212"),
        ("GBM", "", "no location recorded"),
    ]
