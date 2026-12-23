from datetime import timedelta

from app.models.models import (
    Admin,
    Category,
    Course,
    Event,
    EventOccurrence,
    Organization,
    Schedule,
    ScheduleOrg,
    UserSavedEvent,
)
from scraper.scripts.repair_course_orgs import repair
from scraper.transforms.soc_events import SOC_SOURCE_URL


def test_merges_the_org_of_an_old_title(
    db, org_factory, category_factory, event_factory, user_factory, admin_factory
):
    old = org_factory(name="15-435 Foundations of Blockchains", type="COURSE")
    new = org_factory(name="15-435 Distributed Systems", type="COURSE")
    db.add(
        Course(course_number="15435", course_name="Distributed Systems", org_id=new.id)
    )
    old_recitations = category_factory(org_id=old.id, name="Recitations")
    new_recitations = category_factory(org_id=new.id, name="Recitations")
    custom = category_factory(org_id=old.id, name="Office hours")

    def section(org, category, title, **kwargs):
        return event_factory(
            org=org, category=category, title=title, source_url=SOC_SOURCE_URL, **kwargs
        )

    stored_twice = section(old, old_recitations, "15435 A")
    kept = section(new, new_recitations, "15435 A")
    lecture = section(old, old_recitations, "15435 Lec", semester="Fall_26")
    recitation = section(old, old_recitations, "15435 B", semester="Fall_26")
    start = lecture.start_datetime
    occurrence = EventOccurrence(
        event_id=lecture.id,
        org_id=old.id,
        category_id=old_recitations.id,
        title=lecture.title,
        location=lecture.location,
        start_datetime=start,
        end_datetime=start + timedelta(hours=1),
        event_saved_at=start,
        is_all_day=False,
        recurrence="ONETIME",
    )
    user = user_factory()
    admin_factory(user=user, org=old, category_id=custom.id)
    schedule = Schedule(user_id=user.id, name="Spring")
    db.add_all([occurrence, schedule])
    db.flush()
    db.add_all(
        [
            ScheduleOrg(schedule_id=schedule.id, org_id=old.id),
            UserSavedEvent(
                user_id=user.id, event_id=stored_twice.id, google_event_id="g"
            ),
        ]
    )
    db.flush()
    ids = {"old": old.id, "new": new.id, "custom": custom.id, "kept": kept.id}
    ids |= {"lecture": lecture.id, "recitation": recitation.id}

    for _ in range(2):  # a second run finds nothing to do
        repair(db.connection())
        for table in ("dup", "cat", "ev"):
            db.connection().exec_driver_sql(f"DROP TABLE {table}")
    db.expire_all()

    assert db.get(Organization, ids["old"]) is None
    assert db.query(ScheduleOrg).one().org_id == ids["new"]
    admin = db.query(Admin).one()
    assert (admin.org_id, admin.category_id) == (ids["new"], ids["custom"])
    assert db.query(UserSavedEvent).one().event_id == ids["kept"]

    names = dict(db.query(Category.id, Category.name))
    assert sorted(names.values()) == ["Lectures", "Office hours", "Recitations"]
    events = {event.id: event for event in db.query(Event)}
    assert {event.org_id for event in events.values()} == {ids["new"]}
    assert {id: names[event.category_id] for id, event in events.items()} == {
        ids["kept"]: "Lectures",
        ids["lecture"]: "Lectures",
        ids["recitation"]: "Recitations",
    }
    moved = db.query(EventOccurrence).one()
    assert (moved.org_id, names[moved.category_id]) == (ids["new"], "Lectures")
