"""The club list and an org's own page."""

from datetime import datetime, time, timedelta

import pytest
from sqlalchemy import event

from app.models.models import CalendarSource, Event, Organization
from app.utils.date import DEFAULT_TZ

DAY = timedelta(days=1)
NOW = datetime.now(DEFAULT_TZ)
TODAY = NOW.date()
SATURDAY = TODAY + timedelta(days=(5 - TODAY.weekday()) % 7 or 7)


@pytest.fixture
def club(db, org_factory):
    def add(name="Chess", type="CLUB", **fields):
        org = org_factory(name=name, type=type, **fields)
        db.commit()
        return org

    return add


@pytest.fixture
def hold(db, event_factory, occurrence_factory):
    """One event for each day (a date, or days from today), as clubs post their meetings."""

    def add(org, title, *days, hour=13, length=timedelta(hours=1), **fields):
        for day in days:
            day = TODAY + day * DAY if isinstance(day, int) else day
            start = datetime.combine(day, time(hour), DEFAULT_TZ)
            row = event_factory(org=org, title=title, start_datetime=start, **fields)
            occurrence_factory(row.id, start, length)
        db.commit()
        return row

    return add


@pytest.fixture
def directory(client):
    def get():
        response = client.get("/api/clubs")
        assert response.status_code == 200
        return response.get_json()

    return get


@pytest.fixture
def summary(client):
    def get(org):
        response = client.get(f"/api/organizations/{org.id}/summary")
        assert response.status_code == 200
        return response.get_json()

    return get


def day_of(event):
    return datetime.fromisoformat(event["start_datetime"]).astimezone(DEFAULT_TZ).date()


def test_clubs_with_something_scheduled_come_first_then_by_name(directory, club, hold):
    club("zebra club")
    hold(club("Chess"), "Match", -3)
    hold(club("Later"), "Match", 9, -1)
    sooner = club("Sooner")
    hold(sooner, "Match", 5, -7)
    hold(sooner, "Lesson", 2, location="Tepper 1300")
    hold(club("15-122 Imperative", type="COURSE"), "Review", 1)
    hold(club("Career Center", type="GROUP"), "Fair", 1)

    clubs = directory()

    assert [c["name"] for c in clubs] == ["Sooner", "Later", "Chess", "zebra club"]
    upcoming = clubs[0]["next"]
    assert day_of(upcoming) == TODAY + 2 * DAY
    assert upcoming | {"start_datetime": None} == {
        "title": "Lesson",
        "start_datetime": None,
        "is_all_day": False,
        "event_timezone": "America/New_York",
        "location": "Tepper 1300",
        "repeats": None,
    }
    assert clubs[2]["next"] is None


def test_a_club_says_what_it_is(directory, club, db):
    about = "The Origami Club folds paper every Monday evening."
    folders = club("Origami", description=f"{about}\n\nCome by.", tags=["Social"])
    db.get(Organization, folders.id).logo_url = "https://logo.test"
    db.commit()
    club("Quiet")

    origami, quiet = directory()

    assert (origami["about"], origami["tags"]) == (about, ["Social"])
    assert origami["logo"] == "https://logo.test"
    assert (quiet["about"], quiet["tags"], quiet["logo"]) == (None, [], None)


def test_what_is_on_now_is_next_but_not_what_began_days_ago(directory, club, hold):
    chess = club()
    hold(chess, "Match", 3)
    hold(chess, "Merch sale", -5, length=30 * DAY)
    assert directory()[0]["next"]["title"] == "Match"

    hold(chess, "Tournament", 0, hour=0, length=2 * DAY)
    assert directory()[0]["next"]["title"] == "Tournament"


@pytest.mark.parametrize(("minutes", "is_on"), [(50, True), (70, False)])
def test_what_does_not_say_when_it_ends_is_on_for_an_hour(
    client, summary, club, event_factory, occurrence_factory, db, minutes, is_on
):
    chess = club()
    start = datetime.now(DEFAULT_TZ) - timedelta(minutes=minutes)
    game = event_factory(org=chess, title="Open board", start_datetime=start)
    occurrence_factory(game.id, start, timedelta(0))
    db.commit()

    assert bool(summary(chess)["upcoming"]) is is_on
    assert bool(client.get("/api/events/next").get_json()) is is_on
    page = client.get(f"/api/events/{game.id}/page").get_json()
    assert bool(page["next_dates"]) is is_on
    # To show, there is no end.
    assert page["date"]["end"] == page["date"]["start"]


def test_the_number_of_queries_does_not_grow_with_the_clubs(
    directory, club, hold, session_factory
):
    queries = []
    event.listen(
        session_factory.kw["bind"],
        "before_cursor_execute",
        lambda *args: queries.append(args[2]),
    )
    for n in range(5):
        hold(club(f"Club {n}"), "Match", 1, -1)
    queries.clear()

    assert len(directory()) == 5
    assert len([query for query in queries if query.startswith("SELECT")]) == 4


def test_events_of_a_switched_off_calendar_are_left_out(
    directory, summary, club, hold, db, calendar_source_factory, category_factory
):
    chess = club()
    source = calendar_source_factory(
        org_id=chess.id, category_id=category_factory(org_id=chess.id).id
    )
    db.get(CalendarSource, source.id).active = False
    match = hold(chess, "Match", 1)
    db.get(Event, match.id).calendar_source_id = source.id
    db.commit()

    assert directory()[0]["next"] is None
    assert summary(chess)["upcoming"] == []


def test_a_page_has_what_the_club_is_and_how_to_join(summary, club, db):
    chess = club(description="We play.", tags=["Gaming"])
    row = db.get(Organization, chess.id)
    row.website, row.join_url = "https://chess.test", "https://join.test"
    row.logo_url = "https://logo.test"
    db.commit()

    assert summary(chess) == {
        "org_id": chess.id,
        "name": "Chess",
        "type": "CLUB",
        "description": "We play.",
        "tags": ["Gaming"],
        "website": "https://chess.test",
        "join_url": "https://join.test",
        "managed": False,
        "source": None,
        "yours": False,
        "claimed": False,
        "declined": False,
        "is_open": False,
        "followers": None,
        "logo": "https://logo.test",
        "upcoming": [],
        "past": [],
    }


def test_a_series_is_said_once_with_its_next_date(summary, club, hold):
    chess = club()
    saturdays = [SATURDAY + n * 7 * DAY for n in range(-6, 3) if n != -2]
    hold(chess, "Open play", *saturdays, source_url="https://x.test")
    final = hold(chess, "Final", SATURDAY + 40 * DAY)

    page = summary(chess)

    play, last = page["upcoming"]
    assert (play["title"], day_of(play), play["more_dates"]) == (
        "Open play",
        SATURDAY,
        2,
    )
    assert play["day"] == SATURDAY.isoformat()
    assert play["usual_days"] == [{"day": "SA", "time": "13:00"}]
    # It can be the secret link of a calendar.
    assert "source_url" not in play
    assert (last["event_id"], last["more_dates"], last["usual_days"]) == (
        final.id,
        0,
        [],
    )
    assert page["past"] == []


@pytest.mark.parametrize(
    "weeks",
    [
        (0, 1, 2),  # too few to be a habit
        (0, 2, 4, 6),  # every other week is not most weeks
        (-5, -4, -3, -2),  # over, though it goes on on another day
    ],
)
def test_usual_days_are_only_what_the_dates_show(summary, club, hold, weeks):
    chess = club()
    hold(chess, "Open play", *(SATURDAY + n * 7 * DAY for n in weeks))
    hold(chess, "Open play", SATURDAY + DAY)

    [play] = summary(chess)["upcoming"]
    assert play["usual_days"] == []


def test_each_day_has_its_usual_time(summary, club, hold):
    chess = club()
    weeks = [n * 7 * DAY for n in range(4)]
    hold(chess, "Practice", *(SATURDAY + w for w in weeks), hour=12)
    # Sundays are at a different time every week.
    for hour, week in enumerate(weeks, start=15):
        hold(chess, "Practice", SATURDAY + DAY + week, hour=hour)

    [practice] = summary(chess)["upcoming"]
    assert practice["usual_days"] == [
        {"day": "SU", "time": None},
        {"day": "SA", "time": "12:00"},
    ]


def test_a_recurrence_rule_says_how_the_event_repeats(
    summary, club, hold, db, recurrence_rule_factory
):
    chess = club()
    for title, interval in (("Weekly", 1), ("Fortnightly", 2)):
        row = hold(chess, title, interval)
        recurrence_rule_factory(event_id=row.id, interval=interval)
    hold(chess, "Once", 3)
    db.commit()

    assert [e["repeats"] for e in summary(chess)["upcoming"]] == [
        "weekly",
        "other",
        None,
    ]


def test_a_meeting_posted_date_by_date_repeats_too(directory, summary, club, hold):
    chess, party = club("Chess"), club("Party")
    hold(chess, "Open play", -6, 1, 8)
    hold(party, "Social", 2, 5)

    assert [c["next"]["repeats"] for c in directory()] == ["weekly", "other"]
    assert [summary(org)["upcoming"][0]["repeats"] for org in (chess, party)] == [
        "weekly",
        "other",
    ]


def test_past_events_stand_in_when_nothing_is_scheduled(summary, club, hold):
    chess = club()
    hold(chess, "Match", -30, -10)
    hold(chess, "Party", -3)
    hold(chess, "Founding", -400)

    page = summary(chess)

    assert page["upcoming"] == []
    assert [(e["title"], day_of(e)) for e in page["past"]] == [
        ("Party", TODAY - 3 * DAY),
        ("Match", TODAY - 10 * DAY),
    ]


def test_unknown_org(client, engine):
    assert client.get("/api/organizations/999/summary").status_code == 404
