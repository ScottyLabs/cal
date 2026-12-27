"""Which class sections a schedule shows."""

from datetime import timedelta

import pytest
from sqlalchemy import event as sa_event

from app.models.models import Course, Event, ScheduleOrg

from ..conftest import ALICE, BOB
from .conftest import DOHA, NOW, PITTSBURGH


def state(course, semester="Spring_27"):
    term = next(term for term in course["terms"] if term["semester"] == semester)
    return term["chosen"], term["needs"], term["missing"]


@pytest.mark.parametrize(
    ("sections", "chosen", "needs"),
    [
        (["A"], ["A"], None),
        (["Lec", "A"], ["Lec", "A"], None),
        # Everyone in the course has the one lecture.
        (["Lec", "A", "B"], ["Lec"], "section"),
        (["A", "B"], [], "section"),
        (["Lec 1", "Lec 2", "A"], ["A"], "lecture"),
        (["Lec 1", "Lec 2", "A", "B"], [], "section"),
        # The lecture depends on the campus.
        (["Lec 1", "A", ("Lec 3", DOHA), ("W", DOHA)], [], "section"),
    ],
)
def test_before_a_choice_only_what_is_certain_is_shown(
    add_course, occurrences, schedule, load, sections, chosen, needs, going
):
    schedule_id = schedule(add_course(*sections))
    occurrences()

    course = load(schedule_id)

    assert state(course) == (chosen, needs, [])
    assert going(schedule_id) == sorted(chosen)


def test_a_choice_shows_its_lecture_and_section(
    db, add_course, event_factory, occurrences, schedule, choose, load, going
):
    org = add_course("Lec 1", "Lec 2", "A", "B", ("Lec 3", DOHA), ("W", DOHA))
    occurrences()
    schedule_id = schedule(org)

    assert choose(schedule_id, org, "B").status_code == 200
    assert state(load(schedule_id)) == (["B"], "lecture", [])

    choose(schedule_id, org, "Lec 2")
    course = load(schedule_id)
    assert state(course) == (["Lec 2", "B"], None, [])
    assert going(schedule_id) == ["B", "Lec 2"]

    choose(schedule_id, org, "A")
    assert state(load(schedule_id)) == (["Lec 2", "A"], None, [])

    # Doha has one lecture, so it comes with the section.
    choose(schedule_id, org, "W")
    assert going(schedule_id) == ["Lec 3", "W"]


def test_sections_are_listed_with_their_times(add_course, schedule, load):
    schedule_id = schedule(add_course("B", "Lec 1", "AA", "A"))

    [term] = load(schedule_id)["terms"]

    assert [section["name"] for section in term["sections"]] == [
        "Lec 1",
        "A",
        "B",
        "AA",
    ]
    assert term["sections"][1] | {"first_day": None, "last_day": None} == {
        "name": "A",
        "is_lecture": False,
        "location": PITTSBURGH,
        "event_timezone": "America/New_York",
        "first_day": None,
        "last_day": None,
        "meetings": [
            {
                "days": ["TU"],
                "start_datetime": NOW.isoformat(),
                "end_datetime": (NOW + timedelta(hours=2)).isoformat(),
                "room": None,
            }
        ],
    }


def test_the_choice_survives_a_new_import(
    db, add_course, occurrences, schedule, choose, load, going
):
    org = add_course("Lec", "A", "B")
    schedule_id = schedule(org)
    choose(schedule_id, org, "B")

    db.query(Event).delete()
    for name in ("B", "Lec", "A"):
        add_course.section(org, name)
    db.commit()
    occurrences()

    assert going(schedule_id) == ["B", "Lec"]


def test_a_section_that_is_gone_is_named_and_nothing_takes_its_place(
    db, add_course, occurrences, schedule, choose, load, going
):
    org = add_course("Lec", "A", "B")
    schedule_id = schedule(org)
    choose(schedule_id, org, "B")
    db.query(Event).filter(Event.title == "15122 B").delete()
    db.commit()
    occurrences()

    course = load(schedule_id)
    assert state(course) == (["Lec"], "section", ["B"])
    assert going(schedule_id) == ["Lec"]

    choose(schedule_id, org, "A")
    assert state(load(schedule_id)) == (["Lec", "A"], None, [])


def test_a_choice_is_for_one_semester(
    add_course, occurrences, schedule, choose, load, going
):
    org = add_course(
        "A", "B", ("A", PITTSBURGH, "Fall_27"), ("B", PITTSBURGH, "Fall_27")
    )
    occurrences()
    schedule_id = schedule(org)
    assert state(load(schedule_id), "Fall_27") == ([], "section", [])

    choose(schedule_id, org, "A")

    course = load(schedule_id)
    assert state(course) == (["A"], None, [])
    assert state(course, "Fall_27") == ([], None, [])
    assert len(going(schedule_id)) == 1

    choose(schedule_id, org, "B", "Fall_27")
    course = load(schedule_id)
    assert state(course) == (["A"], None, [])
    assert state(course, "Fall_27") == (["B"], None, [])

    choose(schedule_id, org, None)
    assert going(schedule_id) == ["B"]


def test_a_semester_that_ended_is_not_offered_but_keeps_its_choice(
    db, add_course, occurrences, schedule, load, going
):
    org = add_course(
        ("A", PITTSBURGH, "Fall_26", -2), ("B", PITTSBURGH, "Fall_26", -2), "A", "B"
    )
    occurrences()
    schedule_id = schedule(org)
    link = db.query(ScheduleOrg).filter_by(schedule_id=schedule_id).one()
    link.sections = {"Fall_26": ["B"]}
    db.commit()

    course = load(schedule_id)

    assert [term["semester"] for term in course["terms"]] == ["Spring_27"]
    assert going(schedule_id) == ["B"]


def test_choosing_adds_the_course_and_only_to_this_schedule(
    add_course, occurrences, schedule, choose, load
):
    org = add_course("A", "B")
    occurrences()
    other = schedule(org)
    mine = schedule()

    choose(mine, org, "B")

    assert state(load(mine)) == (["B"], None, [])
    assert state(load(other)) == ([], "section", [])


def test_choosing_keeps_the_courses_in_the_order_they_were_added(
    client, bearer, add_course, schedule, choose
):
    courses = [add_course("A", "B", name=name) for name in ("One", "Two", "Three")]
    schedule_id = schedule(*courses)

    choose(schedule_id, courses[0], "B")
    choose(schedule_id, courses[1], "A")

    response = client.get(
        f"/api/schedule?schedule_id={schedule_id}", headers=bearer(**ALICE)
    )
    assert [course["name"] for course in response.get_json()["courses"]] == [
        "One",
        "Two",
        "Three",
    ]


def test_a_club_comes_with_its_logo(client, bearer, org_factory, schedule):
    club = org_factory(name="Origami Club", type="CLUB")
    club.logo_url = "https://logo.test"
    schedule_id = schedule(club)

    response = client.get(
        f"/api/schedule?schedule_id={schedule_id}", headers=bearer(**ALICE)
    )
    assert response.get_json()["clubs"] == [
        {"org_id": club.id, "name": "Origami Club", "logo": "https://logo.test"}
    ]


def test_bad_choices_change_nothing(db, add_course, schedule, choose, load):
    org = add_course("A", "B")
    schedule_id = schedule(org)

    assert choose(schedule_id, org, "A", user=BOB).status_code == 404
    assert choose(0, org, "A").status_code == 404
    assert choose(schedule_id, org, "Z").status_code == 400
    assert choose(schedule_id, org, ["A"]).status_code == 400
    assert choose(schedule_id, org, "A", "Fall_30").status_code == 404

    assert db.query(ScheduleOrg).one().sections is None


def test_signed_out_users_cannot_choose(client, add_course):
    org = add_course("A")
    response = client.put(
        f"/api/schedules/1/organizations/{org.id}/section",
        json={"semester": "Spring_27", "section": "A"},
    )
    assert response.status_code == 401


def test_the_number_of_queries_does_not_grow_with_the_schedule(
    engine, add_course, occurrences, schedule, load
):
    orgs = [add_course("Lec", "A", "B", name=f"15-12{n} Principles") for n in range(5)]
    occurrences()
    schedules = [schedule(orgs[0]), schedule(*orgs)]
    counts = []
    # The first request of a person saves their Andrew ID.
    load(schedules[0])

    def count(*args):
        counts[-1] += 1

    sa_event.listen(engine, "before_cursor_execute", count)
    try:
        for schedule_id in schedules:
            counts.append(0)
            load(schedule_id)
    finally:
        sa_event.remove(engine, "before_cursor_execute", count)

    assert 0 < counts[0] == counts[1]


def test_a_section_without_a_time_is_offered_and_never_guessed(
    db, add_course, schedule, choose, load, client
):
    org = add_course("Lec", "A")
    untimed = {"Spring_27": {"B": "Pittsburgh, Pennsylvania"}}
    db.add(
        Course(course_number="15122", course_name="P", org_id=org.id, untimed=untimed)
    )
    db.commit()
    schedule_id = schedule(org)

    [term] = load(schedule_id)["terms"]
    # Someone in B would else be put in A, the only one with a time.
    assert (term["chosen"], term["needs"]) == (["Lec"], "section")
    assert choose(schedule_id, org, "B").status_code == 200
    [term] = load(schedule_id)["terms"]
    assert (term["chosen"], term["needs"]) == (["Lec", "B"], None)
    assert [s["meetings"] for s in term["sections"] if s["name"] == "B"] == [[]]

    [term] = client.get("/api/courses/15122").get_json()["terms"]
    assert [s["name"] for s in term["sections"]] == ["Lec", "A", "B"]
