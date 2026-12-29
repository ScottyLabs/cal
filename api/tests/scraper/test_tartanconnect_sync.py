from datetime import datetime, timedelta, timezone

import pytest

from app.models.models import (
    Cancellation,
    Event,
    EventOccurrence,
    GoingDate,
    GoingTitle,
    Organization,
    Update,
    UserSavedEvent,
)
from app.services.import_blocks import block_import
from app.utils.date import DEFAULT_TZ, infer_semester_from_datetime
from scraper import tartanconnect, university
from scraper.tartanconnect import Feed, Post, group_url

NOON = datetime.now(DEFAULT_TZ).replace(hour=12, minute=0, second=0, microsecond=0)


def listing(id, title="Practice", days=7, place="Wiegand Gym", group="Fencing Club"):
    start = NOON + timedelta(days=days)
    end = start + timedelta(hours=2)
    return Post(str(id), title, group, start, end, place, None, ["Fitness"])


def link(id):
    return f"https://tartanconnect.cmu.edu/rsvp_boot?id={id}"


@pytest.fixture
def run(db, agent_run):
    first = datetime.now(timezone.utc)

    def run(*listings, groups=(), made=0, no_events=(), odd=()):
        """`made`: which feed it is. An event is gone when a later one lacks it too."""
        odd = {link(id) for id in odd}
        urls = {link(id) for id in no_events} | {post.url for post in listings}
        feed = Feed(list(listings), urls | odd, odd, first + timedelta(hours=made))
        tartanconnect.save(db, agent_run("tartanconnect"), (list(groups), feed))
        db.expire_all()

    return run


@pytest.fixture
def stored(db):
    def stored(id):
        return db.query(Event).filter_by(source_url=link(id)).one()

    return stored


@pytest.fixture
def student(db, user_factory):
    return user_factory()


@pytest.fixture
def go(db, student):
    def go(event):
        day = event.start_datetime.astimezone(DEFAULT_TZ).date()
        db.add(UserSavedEvent(user_id=student.id, event_id=event.id))
        db.add(GoingDate(user_id=student.id, event_id=event.id, day=day, going=True))
        db.flush()
        return event.id

    return go


@pytest.fixture
def goes_to(db):
    def goes_to():
        saved = {id for (id,) in db.query(UserSavedEvent.event_id)}
        assert saved == {id for (id,) in db.query(GoingDate.event_id)}
        return saved

    return goes_to


def shown(db):
    """The dates on the calendar, by event."""
    return {
        o.event_id: (
            o.title,
            (o.start_datetime.astimezone(DEFAULT_TZ) - NOON).days,
            o.location,
        )
        for o in db.query(EventOccurrence)
    }


@pytest.mark.parametrize(
    "change, expected",
    [
        ({}, ("Practice", 7, "Wiegand Gym")),
        ({"days": 9}, ("Practice", 9, "Wiegand Gym")),
        ({"days": 200}, ("Practice", 200, "Wiegand Gym")),
        ({"title": "Open practice"}, ("Open practice", 7, "Wiegand Gym")),
        ({"place": "Skibo Gym"}, ("Practice", 7, "Skibo Gym")),
    ],
)
def test_a_changed_event_keeps_its_row_and_who_goes(
    db, run, stored, go, goes_to, change, expected
):
    run(listing(1))
    id = go(stored(1))

    run(listing(1, **change))

    assert db.query(Event).count() == 1
    assert shown(db) == {id: expected}
    assert goes_to() == {id}


def test_an_event_that_is_gone_is_deleted_unless_it_is_over(
    db, run, stored, go, goes_to
):
    run(listing(1), listing(2, title="Final"), listing(3, title="First", days=-1))
    go(stored(1))
    final = go(stored(2))
    first = stored(3).id

    for made in (0, 1):
        run(listing(2, title="Final"), made=made)

    assert shown(db).keys() == {final, first}
    assert goes_to() == {final}


def test_a_short_list_deletes_nothing(db, run, logs):
    everything = [listing(n, days=n) for n in range(1, 40)]
    run(*everything)

    run(*everything[:5])
    run(*everything[:5], made=1)

    assert db.query(Event).count() == 39
    assert "34 events are missing" in logs.text


def test_an_event_is_gone_when_two_feeds_lack_it(db, run, stored):
    def ids():
        return {event.source_url for event in db.query(Event)}

    run(listing(1), listing(2, days=8), listing(3, days=9), listing(4, days=10))

    # The second is still in the feed, but only a hold now.
    run(listing(1), no_events=[2])
    assert ids() == {link(1), link(3), link(4)}
    # The same feed again says nothing new.
    run(listing(1), no_events=[2])
    run(listing(1), listing(4, days=10), made=1)
    assert ids() == {link(1), link(4)}
    # It was back, so this is the first time again.
    run(listing(1), made=2)
    assert ids() == {link(1), link(4)}


@pytest.mark.parametrize("is_canceled", [True, False])
def test_an_edited_event_that_is_canceled_or_gone(
    db, run, stored, go, user_factory, admin_factory, is_canceled
):
    other = listing(2, title="Social")
    run(listing(1), other)
    event = stored(1)
    event.user_edited, event.title = [1], "Open practice"
    host = user_factory(oidc_sub="host")
    admin_factory(user=host, org=event.org)
    id = go(event)
    for made in (1, 2):
        canceled = [listing(1)._replace(is_canceled=True)] if is_canceled else []
        run(other, *canceled, made=made)
    [update] = db.query(Update)
    assert update.kind == ("canceled" if is_canceled else "gone")
    assert db.query(Event).filter_by(id=id).count() == (not is_canceled)
    if not is_canceled:
        assert (update.user_id, update.facts) == (host.id, {"site": "TartanConnect"})


def test_an_event_that_cannot_be_read_stays(db, run, stored):
    run(listing(1), listing(2, title="Social"))
    for made in (1, 2):
        run(listing(1), made=made, odd=[2])
    assert stored(2).title == "Social"


def test_an_edited_event_that_was_missing_once_is_back(db, run, stored):
    others = [listing(2, days=8)]
    run(listing(1), *others)
    stored(1).user_edited = [1]
    db.flush()
    run(*others, made=1)
    run(listing(1), *others, made=2)
    run(*others, made=3)
    assert stored(1)


def test_a_sale_that_is_on_goes_once_it_is_known_to_be_none(db, run, stored, go):
    run(listing(1, "Merch", days=-1), listing(2, "Show", days=-1))
    db.query(EventOccurrence).update({"end_datetime": NOON + timedelta(days=90)})
    go(stored(1))
    # The second is in no feed any more, because it is over.
    run(no_events=[1])
    run(no_events=[1], made=1)
    assert [event.title for event in db.query(Event)] == ["Show"]
    assert db.query(Cancellation).count() == 0


def test_what_would_not_be_let_in_today_goes_also_when_it_is_over(db, run, stored):
    run(listing(1, "Workshop", days=-1), listing(2, "Show", days=-1))
    stored(1).title = "HOLD for Workshop"
    db.commit()
    for made in (0, 1):
        run(made=made)
    assert [event.title for event in db.query(Event)] == ["Show"]


def test_dates_of_a_series_move_one_by_one(db, run, stored, go, goes_to):
    run(listing(1, days=7), listing(2, days=14), listing(3, days=21))
    ids = [go(stored(n)) for n in (1, 2, 3)]

    # The first two trade places, and the third is no longer listed.
    run(listing(1, days=14), listing(2, days=7))
    run(listing(1, days=14), listing(2, days=7), made=1)
    assert {id: date[1] for id, date in shown(db).items()} == {ids[0]: 14, ids[1]: 7}

    # Everything a week later, and a new date where the first one was.
    run(listing(1, days=21), listing(2, days=14), listing(4, days=7))
    assert {id: date[1] for id, date in shown(db).items()} == {
        ids[0]: 21,
        ids[1]: 14,
        stored(4).id: 7,
    }
    assert goes_to() == set(ids[:2])


def test_who_goes_every_time_still_goes_to_a_date_that_gets_a_title_of_its_own(
    db, run, stored, student
):
    run(listing(1), listing(2, days=14))
    event = stored(2)
    db.add(GoingTitle(user_id=student.id, org_id=event.org_id, title="Practice"))
    db.flush()

    run(listing(1), listing(2, days=14, title="Practice with snacks"))

    saved = db.query(UserSavedEvent.user_id, UserSavedEvent.event_id).all()
    assert saved == [(student.id, event.id)]


@pytest.fixture
def campus(db, agent_run):
    """The calendar of the university, which is better than TartanConnect. It lists the same event under a longer name."""

    def campus(*days, **change):
        listed = [listing(1, days=30), *(listing(n, days=n) for n in days)]
        posts = [
            university.Post(
                "Student Affairs",
                f"Swing {post.title} Night" if post.id != "1" else "Concert",
                post.start,
                post.end,
                post.location,
                None,
                f"https://events.cmu.edu/event/{post.id}",
            )._replace(**(change if post.id != "1" else {}))
            for post in listed
        ]
        hosts = {post.host for post in posts}
        feed = university.Feed(posts, set(), hosts)
        university.save(db, agent_run("university"), feed)
        db.expire_all()

    return campus


def test_who_goes_every_time_goes_to_the_date_that_a_better_site_has(
    db, run, stored, campus, student
):
    weeks = [listing(n, "Swing Night", days=n) for n in (7, 14, 21)]
    run(*weeks)
    org_id = stored(7).org_id
    db.add(GoingTitle(user_id=student.id, org_id=org_id, title="Swing Night"))
    db.flush()
    campus(14)
    [saved] = db.query(UserSavedEvent)
    there = db.get_one(Event, saved.event_id)
    assert there.title == "Swing Practice Night"

    # That site takes it down, and the club still has it.
    campus()
    run(*weeks, made=1)
    assert stored(14).id == there.id
    assert {event.title for event in db.query(Event)} == {"Concert", "Swing Night"}
    assert db.query(Cancellation).count() == db.query(Update).count() == 0


def test_an_event_that_is_run_here_stays_whoever_else_lists_it(
    db, run, stored, campus, go, goes_to
):
    run(listing(14, "Swing Night", days=14))
    event = stored(14)
    # Nobody edited what TartanConnect says.
    event.guest_list, event.spots = True, 1
    id = go(event)
    campus(14)
    run(listing(14, "Swing Night", days=14), made=1)
    assert stored(14).id == id and goes_to() == {id}
    assert db.query(Event).count() == 2


SWING = listing(14, "Swing Night", days=14)
LATER = listing(14, "Swing Night", days=15)
OFF = {"is_canceled": True}
CLUB, CAMPUS = "Swing Night", "Swing Practice Night"


@pytest.mark.parametrize(
    "steps, left",
    [
        # The university cancels, and the club still has it.
        ([SWING, {}, OFF, SWING, SWING], None),
        # The club cancels, and the university still has it.
        ([SWING, {}, SWING._replace(**OFF), {}, {}], None),
        # Before the other one had it at all.
        ([SWING._replace(**OFF), {}], None),
        # By hand, also after it was edited here.
        ([SWING, "delete", SWING, SWING, {}], None),
        ([SWING, "edit", "delete", SWING, SWING], None),
        # Something new is said about it.
        ([SWING, "delete", SWING, LATER], CLUB),
        ([SWING, "edit", "delete", SWING, LATER], CLUB),
        ([SWING, "delete", SWING._replace(title="Swing Ball")], "Swing Ball"),
        ([SWING, {}, OFF, SWING, {"title": "Swing Practice Night at 5"}, SWING],
         "Swing Practice Night at 5"),
        # That it was canceled is no news any more.
        ([OFF, LATER, OFF], CLUB),
        # Whoever canceled it has it again.
        ([SWING, {}, OFF, SWING, {}], CAMPUS),
        ([SWING, {}, SWING._replace(**OFF), {}, SWING, {}], CAMPUS),
        # The club posted it again, in another place.
        ([SWING, SWING._replace(id="15", location="Skibo"), {}], CAMPUS),
    ],
)  # fmt: skip
def test_what_was_canceled_stays_canceled_until_something_new_is_said(
    db, run, campus, steps, left
):
    """Each step is what TartanConnect lists, how the university lists it, or what a host does here."""
    for step in steps:
        found = db.query(Event).filter(Event.title != "Concert").first()
        if step == "delete":
            block_import(db, found, was_canceled=False)
            db.delete(found)
        elif step == "edit":
            found.title, found.user_edited = "Dance", [1]
            found.start_datetime += timedelta(hours=1)
        elif isinstance(step, dict):
            campus(14, **step)
        else:
            run(step)
        db.flush()
    titles = [title for (title,) in db.query(Event.title) if title != "Concert"]
    assert titles == ([left] if left else [])


def test_a_date_on_the_page_of_others_stays_canceled_after_it_was_edited(db, campus):
    """All dates have one link, so the one that was canceled is not one of those that are on."""
    page = {"url": "https://events.cmu.edu/event/7"}
    campus(7, 14, **page)
    later = db.query(Event).filter(Event.title != "Concert")
    event = later.order_by(Event.start_datetime.desc()).first()
    event.title, event.user_edited = "Dance", [1]
    block_import(db, event, was_canceled=False)
    db.delete(event)
    db.flush()
    for _ in range(2):
        campus(7, 14, **page)
        assert [e.start_datetime.date() for e in later] == [listing(7).start.date()]


@pytest.fixture
def old_row(db, org_factory, event_factory):
    """An event as the import stored it before it knew events by their link."""
    org = org_factory(name="Fencing Club", type="CLUB")

    def add(id, agent_run, days, title="Practice", org=org):
        start = NOON + timedelta(days=days)
        event = event_factory(
            org=org,
            title=title,
            start_datetime=start,
            location="Wiegand Gym",
            semester=infer_semester_from_datetime(start),
            source_url=link(id),
            user_edited=None,
        )
        event.agent_run_id = agent_run.id
        db.flush()
        return event

    return add


def test_the_first_run_finds_the_rows_of_the_old_import(
    db, run, old_row, agent_run, go, goes_to
):
    first, last = agent_run(), agent_run()
    same = go(old_row(1, last, days=7))
    moved = go(old_row(2, last, days=14))
    # The old import left the past date of an event that moved.
    past = old_row(3, first, days=-20, title="Gala").id
    current = go(old_row(3, last, days=21, title="Gala"))

    run(
        listing(1, days=7),
        listing(2, days=15),
        listing(3, days=22, title="Gala"),
    )

    assert {id: date[1] for id, date in shown(db).items()} == {
        same: 7,
        moved: 15,
        current: 22,
    }
    assert {id for (id,) in db.query(Event.id)} == {same, moved, current, past}
    assert goes_to() == {same, moved, current}


def test_an_event_that_moves_back_takes_its_old_row(db, run, old_row, agent_run):
    before = old_row(1, agent_run(), days=7).id
    old_row(1, agent_run(), days=14)

    run(listing(1, days=7))

    assert {id: date[1] for id, date in shown(db).items()} == {before: 7}
    assert db.query(Event).count() == 1


def test_an_event_posted_twice_survives_when_one_post_is_taken_down(
    db, run, stored, go, goes_to
):
    run(listing(1), listing(2))
    id = go(stored(1))

    run(listing(2))

    assert stored(2).id == id
    assert goes_to() == {id}


def test_a_managers_version_stays(db, run, stored, recurrence_rule_factory):
    run(listing(1), listing(2, title="Social"))
    edited, repeating = stored(1), stored(2)
    edited.user_edited = [1]
    edited.title = "Practice for all"
    recurrence_rule_factory(event_id=repeating.id)
    db.flush()

    run(listing(1, days=8), listing(2, title="Social", days=8))

    assert db.query(Event).count() == 2
    assert edited.title == "Practice for all"
    assert edited.start_datetime == repeating.start_datetime == NOON + timedelta(days=7)


def test_an_event_that_a_manager_already_added_is_not_taken_over(
    db, run, old_row, agent_run, logs
):
    theirs = old_row(9, agent_run(), days=7)
    theirs.agent_run_id = None
    theirs.source_url = None
    theirs.description = "Ours"
    db.flush()

    run(listing(1))
    assert db.query(Event).one() == theirs
    run(listing(2, days=8))
    run(listing(2, days=7))

    assert (theirs.source_url, theirs.description) == (None, "Ours")
    assert db.query(Event).count() == 2
    assert logs.text.count("Skipped, its host has another") == 2


def group(id, name):
    """One of the public list."""
    return {
        **{"id": id, "name": name, "kind": "Department", "categories": []},
        **{"mission": "", "website": tartanconnect.BASE_URL, "logo": None},
    }


def test_hosts(db, run, org_factory, user_factory, admin_factory, stored):
    """The name in the feed is that of the public list, and an org can have another one here."""
    renamed = org_factory(name="Renamed", type="CLUB")
    renamed.join_url = group_url("10")
    admin_factory(user=user_factory(), org=renamed)
    db.flush()

    run(
        listing(1, group="Old Name"),
        listing(2, group="First Year Orientation"),
        listing(3, group="First-Year Orientation", days=8),
        groups=[group("10", "Old Name")],
    )

    assert stored(1).org_id == renamed.id
    assert renamed.name == "Renamed"
    new = db.get(Organization, stored(2).org_id)
    assert (new.name, new.type) == ("First Year Orientation", "GROUP")
    assert stored(3).org_id == new.id


def test_a_host_named_like_a_department_does_not_become_it(
    db, run, org_factory, old_row, agent_run, stored, logs
):
    sasc = org_factory(name="SASC", type="DEPARTMENT")
    before = old_row(2, agent_run(), days=7, title="Tutoring", org=sasc).id

    run(
        listing(1),
        listing(2, title="Tutoring", group="SASC"),
        listing(3, title="Workshop", group="SASC"),
    )

    assert (sasc.type, sasc.join_url) == ("DEPARTMENT", None)
    assert {id for (id,) in db.query(Event.id)} == {before, stored(1).id}
    assert "Skipped the events of SASC" in logs.text
