"""What Google, Outlook and Apple write, and what becomes of it."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.errors.ical import ICalFetchError
from app.models.event_dates import split
from app.models.models import (
    Cancellation,
    Event,
    EventOccurrence,
    GoingDate,
    Update,
    UserSavedEvent,
)
from app.services import ical

NY = ZoneInfo("America/New_York")
TODAY = datetime.now(NY).replace(hour=18, minute=0, second=0, microsecond=0)


def stamp(day: datetime) -> str:
    return day.strftime("%Y%m%dT%H%M%S")


def event(uid="gbm", start=TODAY + timedelta(days=7), *more, title=None, zone=NY.key):
    title = uid.upper() if title is None else title
    lines = [f"UID:{uid}", f"DTSTART;TZID={zone}:{stamp(start)}", f"SUMMARY:{title}"]
    if not any(line.startswith(("DTEND", "DURATION")) for line in more):
        end = stamp(start + timedelta(hours=1))
        lines.append(f"DTEND;TZID={zone}:{end}")
    return "\n".join(["BEGIN:VEVENT", *lines, *more, "END:VEVENT"])


def calendar(*events, zone="X-WR-TIMEZONE:America/New_York"):
    head = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//EN", zone]
    return "\n".join(filter(None, [*head, *events, "END:VCALENDAR"]))


@pytest.fixture
def dates(db):
    def dates(event):
        rows = db.query(EventOccurrence).filter_by(event_id=event.id)
        return sorted(row.start_datetime.astimezone(NY) for row in rows)

    return dates


# ---- Again and again


def test_an_event_that_moves_is_on_one_day_only(db, link, dates, user_factory):
    before = link(calendar(event()))["gbm"]
    id = before.id
    db.add(UserSavedEvent(user_id=user_factory().id, event_id=id))
    db.flush()

    later = TODAY + timedelta(days=9)
    after = link(calendar(event(start=later, title="General meeting")))["gbm"]

    assert (after.id, after.title, dates(after)) == (id, "General meeting", [later])
    assert db.query(UserSavedEvent).one().event_id == id


def test_an_event_that_stops_repeating_has_one_date(link, dates):
    assert (
        len(dates(link(calendar(event("a", TODAY, "RRULE:FREQ=DAILY;COUNT=5")))["a"]))
        == 5
    )
    assert dates(link(calendar(event("a", TODAY)))["a"]) == [TODAY]


@pytest.mark.parametrize("uid", ["a_R{}@google.com", "a_R{}Z@google.com", "b"])
def test_this_and_following_events(db, link, user_factory, uid):
    """The rest of a series is an event of its own then, but not to those who go."""
    days = [TODAY + timedelta(days=1, weeks=n) for n in range(6)]
    rule = "RRULE:FREQ=WEEKLY;COUNT={}"
    first = link(calendar(event("a@google.com", days[0], rule.format(6), title="GBM")))
    event_id, user = first["a@google.com"].id, user_factory().id
    db.add(UserSavedEvent(user_id=user, event_id=event_id))
    day = days[4].date()
    db.add(GoingDate(user_id=user, event_id=event_id, day=day, going=False))
    db.flush()
    new = uid.format(stamp(days[2]))
    # Only Google says what it was when the time is another one too.
    start = days[2] + timedelta(hours=new != "b")
    text = calendar(
        event("a@google.com", days[0], rule.format(2), title="GBM"),
        event(new, start, rule.format(4), "LOCATION:DH 1212", title="GBM"),
    )
    later = link(text)[new]
    db.flush()
    assert {saved.event_id for saved in db.query(UserSavedEvent)} == {
        event_id,
        later.id,
    }
    assert db.query(GoingDate).one().event_id == later.id
    assert [update.kind for update in db.query(Update)] == ["moved"] * (new != "b")
    assert (later.follows_id, db.query(Cancellation).count()) == (event_id, 0)

    if new == "b":
        return
    # What someone changed here stays as it is, and is not there twice.
    db.get_one(Event, later.id).user_edited = [user]
    db.flush()
    third = event(f"a_R{stamp(days[4])}@google.com", days[4], title="GBM")
    assert len(link(text.replace("END:VCALENDAR", f"{third}\nEND:VCALENDAR"))) == 2


def test_reading_the_same_again_writes_nothing(db, link):
    text = calendar(
        event(
            "a",
            TODAY,
            "RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=9",
            f"EXDATE:{stamp(TODAY)}",
        ),
        event("b", TODAY),
    )
    link(text)
    ids = {id for (id,) in db.query(EventOccurrence.id)}
    link(text)
    assert {id for (id,) in db.query(EventOccurrence.id)} == ids


def test_what_a_person_changed_here_stays(db, link):
    link(calendar(event()))["gbm"].user_edited = [1]
    db.flush()
    assert link(calendar(event(title="Other")))["gbm"].title == "GBM"


@pytest.fixture
def run_here(db, link, user_factory, admin_factory):
    """A weekly event from a linked calendar with something made of it here, a host, and someone who goes."""

    def make(has_host=True, **made):
        event_id = link(calendar(WEEKLY))["gbm"].id
        row = db.get_one(Event, event_id)
        for name, value in made.items():
            setattr(row, name, value)
        host, guest = (user_factory(oidc_sub=name) for name in ("host", "guest"))
        if has_host:
            admin_factory(user=host, org=row.org)
        db.add(UserSavedEvent(user_id=guest.id, event_id=event_id))
        db.flush()
        return event_id, host.id, guest.id

    return make


WEEKS = [TODAY + timedelta(days=1, weeks=n) for n in range(4)]
WEEKLY = event("gbm", WEEKS[0], "RRULE:FREQ=WEEKLY;COUNT=4")
EDITED, SIGN_UPS = {"user_edited": [1]}, {"guest_list": True}


def heard(db):
    db.flush()
    return [(update.kind, update.user_id) for update in db.query(Update)]


@pytest.mark.parametrize(
    ("made", "has_host", "stays"),
    [
        (EDITED, True, True),
        (SIGN_UPS, True, True),
        (EDITED, False, False),
        ({"poster": 3}, True, False),
    ],
)
def test_what_people_made_of_an_event_here_outlives_its_source(
    db, link, run_here, made, has_host, stays
):
    event_id, host, guest = run_here(has_host, **made)
    for _ in range(2):
        link(calendar(event("other")))
    left = db.query(Event).filter_by(id=event_id).one_or_none()
    assert bool(left) == stays
    # Once, and not for each date.
    assert heard(db) == [("gone", host) if stays else ("canceled", guest)]
    if left:
        found = left.calendar_source_id, left.ical_uid, left.source_url
        assert found == (None, None, None)
        assert not db.query(Update).one().by_email
        # It is not there twice when it is listed again.
        link(calendar(WEEKLY, event("other")))
        assert db.query(Event).count() == 2


@pytest.mark.parametrize("made", [{}, EDITED, SIGN_UPS])
@pytest.mark.parametrize(
    "off",
    [
        event("gbm", WEEKS[0], "RRULE:FREQ=WEEKLY;COUNT=4", "STATUS:CANCELLED"),
        event("gbm", WEEKS[0], "RRULE:FREQ=WEEKLY;COUNT=4", title="CANCELED: GBM"),
    ],
)
def test_what_the_source_cancels_is_canceled(db, link, run_here, made, off):
    event_id, _, guest = run_here(**made)
    link(calendar(off))
    assert db.query(Event).filter_by(id=event_id).count() == 0
    assert heard(db) == [("canceled", guest)]
    assert db.query(Cancellation).count() == 4


@pytest.mark.parametrize("made", [{}, EDITED, SIGN_UPS])
def test_one_date_that_the_source_cancels(db, link, run_here, dates, made):
    event_id, _, guest = run_here(**made)
    exception = f"RECURRENCE-ID;TZID={NY.key}:{stamp(WEEKS[1])}"
    text = calendar(WEEKLY, event("gbm", WEEKS[1], exception, "STATUS:CANCELLED"))
    for _ in range(2):
        link(text)
    assert dates(db.get_one(Event, event_id)) == [WEEKS[0], *WEEKS[2:]]
    assert heard(db) == [("canceled", guest)]


def test_the_later_dates_that_a_host_changed_are_canceled_too(db, link, run_here):
    event_id, _, guest = run_here(**EDITED)
    row = db.get_one(Event, event_id)
    shown = min(row.event_occurrences, key=lambda o: abs(o.start_datetime - WEEKS[2]))
    later = split(db, row, shown).id
    link(calendar(event("gbm", WEEKS[0], "STATUS:CANCELLED")))
    assert db.query(Event).filter(Event.id.in_([event_id, later])).count() == 0
    assert db.query(Cancellation).count() == 4


def test_an_event_that_is_gone_goes(link):
    assert link(calendar(event("a"), event("b"))).keys() == {"a", "b"}
    assert link(calendar(event("b"))).keys() == {"b"}
    assert link(calendar()) == {}
    link(calendar(event("a")))
    assert link(calendar(event("a", TODAY, "STATUS:CANCELLED"))) == {}


def test_an_event_that_is_listed_twice_is_there_once(db, link):
    first = link(calendar(event()))["gbm"]
    twin = calendar(event(), event("copy", title="GBM"))
    assert link(twin).keys() == {"gbm"}
    assert db.query(Event).one().id == first.id


# ---- Old ones


def test_a_meeting_that_began_years_ago_is_still_on(link, dates):
    for years in (2, 8):
        start = TODAY - timedelta(weeks=52 * years)
        found = dates(link(calendar(event("gbm", start, "RRULE:FREQ=WEEKLY")))["gbm"])
        assert TODAY in found and TODAY + timedelta(weeks=20) in found
        assert min(found) > TODAY - timedelta(weeks=52 * 3)


def test_only_what_is_over_for_a_year_is_too_old(link):
    start = TODAY - timedelta(weeks=60)
    over = f"RRULE:FREQ=WEEKLY;UNTIL={stamp(start + timedelta(weeks=3))}Z"
    text = calendar(
        event("once", start), event("over", start, over), event("still", TODAY)
    )
    assert ical.preview(ical.read(text)) == {
        "name": "",
        "events": 1,
        "too_old": 2,
        "unreadable": 0,
        "lines": (),
        "titles": ["STILL"],
    }
    assert link(text).keys() == {"still"}


def test_an_event_stays_when_it_gets_old(db, link):
    link(calendar(event("a"), event("b")))
    old = calendar(event("a", TODAY - timedelta(weeks=60)), event("b"))
    assert link(old).keys() == {"a", "b"}


# ---- When


@pytest.mark.parametrize(
    ("rule", "expected"),
    [
        # As Outlook writes it.
        ("FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2;COUNT=3", ["01-12", "02-09", "03-09"]),
        ("FREQ=MONTHLY;BYMONTHDAY=12,20;COUNT=3", ["01-12", "01-20", "02-12"]),
        ("FREQ=WEEKLY;INTERVAL=2;COUNT=3", ["01-12", "01-26", "02-09"]),
        # As Google writes it. The weeks start on Sunday.
        (
            "FREQ=WEEKLY;WKST=SU;INTERVAL=2;COUNT=4;BYDAY=SU,TU",
            ["01-12", "01-24", "01-26", "02-07"],
        ),
        # The last day is in it, also when only the day is given.
        ("FREQ=WEEKLY;UNTIL=20270126", ["01-12", "01-19", "01-26"]),
        ("FREQ=WEEKLY;UNTIL=20270126T230000Z", ["01-12", "01-19", "01-26"]),
        # There are no such days.
        ("FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30", ["01-12"]),
    ],
)
def test_rules(link, dates, rule, expected):
    start = datetime(2027, 1, 12, 18, tzinfo=NY)
    found = dates(link(calendar(event("a", start, f"RRULE:{rule}")))["a"])
    assert [f"{day:%m-%d %H:%M}" for day in found] == [
        f"{day} 18:00" for day in expected
    ]


def test_dates_that_were_added_changed_and_cancelled(link, dates):
    start = datetime(2027, 1, 12, 18, tzinfo=NY)
    week = timedelta(weeks=1)
    days = f"RDATE;TZID={NY.key}:{stamp(start + timedelta(days=2))}"
    moved = event(
        "a",
        start + week + timedelta(hours=2),
        f"RECURRENCE-ID;TZID={NY.key}:{stamp(start + week)}",
    )
    gone = event(
        "a",
        start + 2 * week,
        f"RECURRENCE-ID;TZID={NY.key}:{stamp(start + 2 * week)}",
        "STATUS:CANCELLED",
    )
    text = calendar(event("a", start, "RRULE:FREQ=WEEKLY;COUNT=4", days), moved, gone)
    assert [f"{day:%m-%d %H}" for day in dates(link(text)["a"])] == [
        *("01-12 18", "01-14 18", "01-19 20", "02-02 18")
    ]


def test_dates_that_are_taken_out_in_any_way(link, dates):
    """Google says it in the series, as a canceled date of its own, or both."""
    start = datetime(2027, 1, 12, 18, tzinfo=NY)
    days = [start + timedelta(weeks=n) for n in range(6)]
    rule = "RRULE:FREQ=WEEKLY;COUNT=6"
    before = link(calendar(event("a", start, rule)))["a"].id

    def canceled(day):
        at = f"RECURRENCE-ID;TZID={NY.key}:{stamp(day)}"
        return "\n".join(
            ["BEGIN:VEVENT", "UID:a", at, "STATUS:CANCELLED", "END:VEVENT"]
        )

    series = event(
        "a",
        start,
        rule,
        f"EXDATE;TZID={NY.key}:{stamp(days[1])}",
        f"EXDATE:{stamp(days[2].astimezone(ZoneInfo('UTC')))}Z",
        f"EXDATE;TZID={NY.key}:{stamp(days[3])}",
    )
    after = link(calendar(series, canceled(days[3]), canceled(days[4])))["a"]
    assert (after.id, dates(after)) == (before, [days[0], days[5]])


def test_dates_without_a_rule(link, dates):
    start = datetime(2027, 1, 12, 18, tzinfo=NY)
    more = f"RDATE;TZID={NY.key}:{stamp(start + timedelta(days=2))},{stamp(start + timedelta(days=5))}"
    assert [day.day for day in dates(link(calendar(event("a", start, more)))["a"])] == [
        12,
        14,
        17,
    ]


@pytest.mark.parametrize(
    ("lines", "hours"),
    [
        (["DURATION:PT90M"], 1.5),
        (["DTEND;TZID=America/New_York:20270112T180000"], 0),
        # Before the start.
        (["DTEND;TZID=America/New_York:20270112T170000"], 0),
    ],
)
def test_how_long(link, lines, hours):
    start = datetime(2027, 1, 12, 18, tzinfo=NY)
    found = link(calendar(event("a", start, *lines)))["a"]
    assert found.end_datetime - found.start_datetime == timedelta(hours=hours)


def test_a_whole_day(link, dates):
    weekly = "RRULE:FREQ=WEEKLY;COUNT=3\nEXDATE;VALUE=DATE:20270119"
    text = f"BEGIN:VEVENT\nUID:a\nDTSTART;VALUE=DATE:20270112\nSUMMARY:Fair\n{weekly}\nEND:VEVENT"
    fair = link(calendar(text))["a"]
    start, end = (at.astimezone(NY) for at in (fair.start_datetime, fair.end_datetime))
    assert fair.is_all_day
    assert (start.isoformat(), end.isoformat()) == (
        "2027-01-12T00:00:00-05:00",
        "2027-01-13T00:00:00-05:00",
    )
    assert [day.day for day in dates(fair)] == [12, 26]


@pytest.mark.parametrize(
    ("zone", "own"),
    [
        ("X-WR-TIMEZONE:America/New_York", NY.key),
        ("", NY.key),
        ("X-WR-TIMEZONE:UTC", NY.key),
        # As Outlook names it.
        ("", "Eastern Standard Time"),
    ],
)
def test_the_hour_stays_when_the_clocks_change(link, dates, zone, own):
    start = datetime(2027, 3, 8, 18, tzinfo=NY)
    weekly = event("a", start, "RRULE:FREQ=WEEKLY;COUNT=2", zone=own)
    if own != NY.key:
        weekly = weekly.replace("DTEND", "X-END")
    assert [day.hour for day in dates(link(calendar(weekly, zone=zone))["a"])] == [
        18,
        18,
    ]


def test_a_time_without_a_zone_is_on_the_clock_of_the_calendar(link, dates):
    text = "BEGIN:VEVENT\nUID:a\nDTSTART:20270112T180000\nSUMMARY:x\nEND:VEVENT"
    [day] = dates(link(calendar(text, zone=""))["a"])
    assert day.hour == 18


# ---- What cannot be


def test_one_strange_event_does_not_stop_the_others(link):
    strange = [
        event("hourly", TODAY, "RRULE:FREQ=HOURLY"),
        event("minutes", TODAY, "RRULE:FREQ=DAILY;BYHOUR=1,2,3;BYMINUTE=1,2,3"),
        "BEGIN:VEVENT\nUID:nostart\nSUMMARY:x\nEND:VEVENT",
        "BEGIN:VEVENT\nUID:never\nDTSTART:20279999T180000\nSUMMARY:x\nEND:VEVENT",
    ]
    text = calendar(*strange, event("fine"))
    assert link(text).keys() == {"fine"}
    assert ical.preview(ical.read(text))["unreadable"] == 4


def test_private_events_are_not_copied(link):
    assert link(calendar(event("a", TODAY, "CLASS:PRIVATE"), event("b"))).keys() == {
        "b"
    }


def test_an_event_without_a_title_or_place(link):
    found = link(calendar(event("a", title="")))["a"]
    assert (found.title, found.location, found.description) == (
        "Untitled event",
        "",
        None,
    )


@pytest.mark.parametrize("text", ["", "<html></html>", "BEGIN:VCALENDAR"])
def test_what_is_not_a_calendar(text):
    with pytest.raises(ICalFetchError, match="isn't a calendar"):
        ical.read(text)


def test_a_calendar_that_takes_long_to_read_is_refused(monkeypatch):
    never = "RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30,31"
    text = calendar(*(event(str(i), TODAY, never) for i in range(9)))
    assert len(ical.read(text).entries) == 9
    monkeypatch.setattr(ical, "MAX_SECONDS", 0.1)
    with pytest.raises(ICalFetchError, match="too large"):
        ical.read(text)


def test_a_series_that_ended_long_ago_is_over():
    """Also one that ends after a number of times, or with an old extra date."""
    long_ago = TODAY - timedelta(days=800)
    feed = ical.read(
        calendar(
            event("counted", long_ago, "RRULE:FREQ=WEEKLY;COUNT=10"),
            event("extra", long_ago, "RDATE;TZID=America/New_York:" + stamp(long_ago)),
            event("many", long_ago, "RRULE:FREQ=WEEKLY;COUNT=300"),
            event("endless", long_ago, "RRULE:FREQ=WEEKLY"),
        )
    )
    assert feed.too_old == {"counted", "extra"}
    assert {entry.uid for entry in feed.entries} == {"many", "endless"}


def test_a_link_to_a_meeting_is_kept_apart(db, link):
    """Whoever goes sees it, and nobody else."""
    zoom = "https://cmu.zoom.us/j/123?pwd=abc"
    about = f"Weekly call.<br>Join Zoom Meeting {zoom}\\nPasscode: 5521\\nDial +1 412 555 0100\\nOne tap mobile +14125550100\\,\\,123#\\nBring notes."
    found = link(
        calendar(
            event("a", TODAY, f"LOCATION:{zoom}", f"DESCRIPTION:{about}"),
            event("b", TODAY, f"LOCATION:GHC 4401 or {zoom}"),
            event("c", TODAY, "LOCATION:Zoom Room, Hunt", "DESCRIPTION:Hi"),
        )
    )
    assert {id_: (e.location, e.meeting_url) for id_, e in found.items()} == {
        "a": ("Online", zoom),
        "b": ("GHC 4401", zoom),
        "c": ("Zoom Room, Hunt", None),
    }
    assert found["a"].description == "Weekly call.\n\nBring notes."
