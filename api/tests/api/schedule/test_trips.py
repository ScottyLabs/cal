"""How often the routes that people wait for ask the database, which is 20 ms away."""

# ruff: noqa: F401, F811

import pytest
from sqlalchemy import event, update

from app.models.models import Course, Event, Update
from app.services.updates import HOLD

from ..conftest import ALICE, BOB
from .test_hosting import TODAY, WEEK, api, go, host, hosted, student


@pytest.fixture
def trips(engine):
    """The statements that were sent, without those of the savepoints that the tests need."""
    sent = []

    def note(_connection, _cursor, statement, *_):
        if "SAVEPOINT" not in statement:
            sent.append(statement)

    event.listen(engine, "before_cursor_execute", note)
    yield sent
    event.remove(engine, "before_cursor_execute", note)


# They do not grow with the courses, sign-ups and waitlists of someone.
@pytest.mark.parametrize(
    "path, most",
    [
        (f"/calendar?start={TODAY}&end={TODAY + 6 * WEEK}", 9),
        # One of them is for the messages to its guests.
        ("/events/{event}/page", 8),
        ("/schedule", 4),
        ("/courses/15-122", 6),
        ("/organizations/{host}/summary", 5),
        ("/me/updates", 2),
    ],
)
def test_no_more_queries_than(
    api, go, hosted, add_course, schedule, db, trips, path, most
):
    courses = [add_course("Lec 1", "A", name=f"15-{n} Course") for n in (122, 150, 213)]
    about = {"prerequisites": "15-112", "corequisites": ""}
    number = {"course_number": "15122", "course_name": "Course"}
    db.add(Course(org_id=courses[0].id, about=about, **number))
    schedule(*courses)
    hosted(title="Picnic")
    for n in range(3):
        id = hosted(title=f"Game {n}", guest_list=True, spots=1)
        for user in (student(1), ALICE):
            assert go(user, id, guest_list=True).status_code == 204
        api("PATCH", f"/events/{id}", BOB, location="Wean 5")
    db.execute(update(Update).values(ready_at=Update.ready_at - HOLD))
    db.commit()

    host_id = db.get_one(Event, id).org_id
    trips.clear()
    answer = api("GET", path.format(event=id, host=host_id), ALICE)
    assert answer.status_code == 200
    assert len(trips) <= most, "\n\n".join(trips)
