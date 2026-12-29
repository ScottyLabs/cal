"""What a host asks people when they sign up."""

# ruff: noqa: F401, F811

from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.models.models import (
    CheckIn,
    Event,
    EventOccurrence,
    GoingDate,
    RecurrenceRule,
    User,
    UserSavedEvent,
)
from app.services.clean_up import clean_up

from ..conftest import ALICE, BOB, SITE_ADMIN
from .test_hosting import WEEK, api, at, edit, go, host, hosted, page
from .test_signups import SOON, A, B, C, line, sign_up, times

FOOD = {
    "id": "food",
    "text": "Dietary needs?",
    "choices": ["Vegan", "None"],
    "required": True,
}
NOTE = {"id": "note", "text": "Anything else?", "choices": None, "required": False}


@pytest.fixture
def asks(hosted):
    def create(**fields):
        return hosted(**{"guest_list": True, "questions": [FOOD, NOTE], **fields})

    return create


@pytest.fixture
def join(go):
    def put(user, event_id, day=None, **answers):
        return go(user, event_id, day, guest_list=True, answers=answers).status_code

    return put


@pytest.fixture
def change(api):
    def put(user, event_id, day=SOON, **answers):
        body = {"event_id": event_id, "day": day.isoformat(), "answers": answers}
        return api("PUT", "/calendar/answers", user, **body).status_code

    return put


@pytest.fixture
def said(api):
    """What the host sees on a day: the answers of each guest, in the order of the questions."""

    def get(event_id, day=SOON):
        found = api("GET", f"/events/{event_id}/guests?day={day}", BOB).json
        return [guest["answers"] for guest in found["guests"]]

    return get


@pytest.fixture
def stored(db):
    """Every answer that is still in a table."""

    def get():
        tables = (UserSavedEvent, GoingDate)
        rows = [db.scalars(select(table.answers)).all() for table in tables]
        return [answers for answers in sum(rows, []) if answers]

    return get


def test_an_answer_has_to_fit_its_question(asks, go, join, change, said, line):
    event_id = asks()
    assert go(A, event_id, guest_list=True).status_code == 409
    assert join(A, event_id, food=" ") == join(A, event_id, food="Beef") == 409
    assert join(A, event_id, food=1) == join(A, event_id, food="x" * 201) == 400
    assert line(event_id) == ([], [])

    assert join(A, event_id, food="Vegan", other="Gone meanwhile") == 204
    assert join(B, event_id, food="None", note=" Late ") == 204
    assert said(event_id) == [["Vegan", None], ["None", "Late"]]

    assert change(A, event_id, food="", note="Hi") == 409
    assert change(A, event_id, food="None", note="Hi") == 204
    assert change(C, event_id, food="None") == 404
    assert said(event_id) == [["None", "Hi"], ["None", "Late"]]


def test_some_questions_take_several_answers(asks, join, change, edit, said):
    several = {**FOOD, "several": True, "required": False}
    event_id = asks(questions=[several])
    assert join(A, event_id, food=["None", " Vegan ", "None"]) == 204
    assert join(B, event_id, food=[]) == 204
    assert join(C, event_id, food=["Vegan", "Beef"]) == 409
    assert join(C, event_id, food=["Vegan", 1]) == 400
    assert said(event_id) == [[["None", "Vegan"]], [None]]

    # The host wants only one after all, and another choice.
    edit(event_id, questions=[{**FOOD, "choices": ["Vegan", "Meat"]}])
    assert said(event_id) == [[["None", "Vegan"]], [None]]
    assert change(A, event_id, food=["None", "Vegan"]) == 409
    assert change(A, event_id, food="None") == 204
    assert said(event_id) == [["None"], [None]]


def test_answers_change_until_sign_ups_close(asks, join, change, edit, said):
    event_id = asks()
    join(A, event_id, food="Vegan")
    edit(event_id, signup_closes=at(SOON - WEEK).isoformat())
    assert change(A, event_id, food="None") == 409
    assert said(event_id) == [["Vegan", None]]


def test_a_full_event_keeps_the_order_of_those_who_answer(asks, join, change, line):
    event_id = asks(spots=1)
    for user in (C, A, B):
        join(user, event_id, food="Vegan")
    change(A, event_id, food="None")
    join(C, event_id, food="None")
    assert line(event_id) == ([2], [0, 1])


def test_only_its_hosts_and_they_themselves_read_an_answer(api, asks, join, page):
    event_id = asks()
    secret = "Allergic to walnuts"
    join(A, event_id, food="Vegan", note=secret)
    for user in (None, B, ALICE, SITE_ADMIN):
        assert secret not in str(page(event_id, user=user))
        path = f"/events/{event_id}/guests"
        assert api("GET", path, user).status_code in (401, 403)
    assert page(event_id, user=B)["you"]["answers"] is None
    assert page(event_id, user=A)["you"]["answers"] == {"food": "Vegan", "note": secret}
    assert secret in api("GET", f"/events/{event_id}/guests", BOB).text


def test_a_question_that_changes_keeps_its_answers(
    asks, join, change, edit, said, stored
):
    event_id = asks()
    join(A, event_id, food="Vegan", note="Hi")
    renamed = {**FOOD, "text": "Food?", "choices": ["Meat", "Plants"]}
    size = {"id": "size", "text": "Size?", "required": True}
    assert edit(event_id, questions=[size, renamed, NOTE]).status_code == 200
    assert said(event_id) == [[None, "Vegan", "Hi"]]
    # It was a choice when they chose it.
    assert change(A, event_id, food="Vegan", size="M") == 204
    assert change(A, event_id, food="None", size="M") == 409

    edit(event_id, questions=[renamed])
    assert stored() == [{"food": "Vegan"}]
    assert edit(event_id, guest_list=False).status_code == 400
    edit(event_id, guest_list=False, questions=None)
    assert stored() == []


def test_a_series_asks_once_and_a_date_for_itself(
    asks, go, join, change, said, line, stored
):
    event_id = asks(weekly=True)
    later = SOON + WEEK
    join(A, event_id, food="Vegan")
    join(B, event_id, later, food="None")
    assert (said(event_id), said(event_id, later)) == (
        [["Vegan", None]],
        [["Vegan", None], ["None", None]],
    )
    # Whoever comes back to a date said it for all of them.
    go(A, event_id, later, going=False)
    assert said(event_id, later) == [["None", None]]
    assert go(A, event_id, later, guest_list=True).status_code == 204
    change(A, event_id, later, food="None")
    assert said(event_id) == [["Vegan", None]]
    assert said(event_id, later) == [["None", None]] * 2

    go(A, event_id, later, going=False)
    assert change(A, event_id, later, food="None") == 404
    assert said(event_id) == [["Vegan", None]]
    assert len(stored()) == 2
    go(A, event_id, going=False)
    go(B, event_id, later, going=False)
    assert stored() == []


@pytest.mark.parametrize("every", [True, False])
def test_answers_go_along_when_dates_move(asks, join, edit, said, every):
    event_id = asks(weekly=True)
    third = SOON + 2 * WEEK
    join(A, event_id, None if every else third, food="Vegan")

    # From the second date on it is a series of its own.
    from_second = {"from": (SOON + WEEK).isoformat(), "only": False}
    answer = edit(event_id, dates=from_second, **times(at(SOON + WEEK, 20)))
    assert answer.status_code == 200, answer.json
    rest = answer.json["id"]
    assert rest != event_id
    assert said(rest, third) == [["Vegan", None]]
    assert said(event_id) == ([["Vegan", None]] if every else [])

    only_third = {"from": third.isoformat(), "only": True}
    day_after = third + timedelta(days=1)
    assert edit(rest, dates=only_third, **times(at(day_after))).status_code == 200
    assert said(rest, day_after) == [["Vegan", None]]


def test_answers_stay_when_an_event_starts_and_stops_to_repeat(asks, join, edit, said):
    event_id = asks()
    join(A, event_id, food="Vegan")
    edit(event_id, repeats={"frequency": "WEEKLY", "count": 3})
    assert (said(event_id), said(event_id, SOON + WEEK)) == ([["Vegan", None]], [])
    edit(event_id, repeats=None)
    assert said(event_id) == [["Vegan", None]]


def test_nothing_is_left_of_an_account(api, asks, join, stored):
    event_id, weekly = asks(), asks(weekly=True, title="Chess")
    join(A, event_id, food="Vegan")
    join(A, weekly, SOON, food="Vegan")
    assert len(stored()) == 2
    assert api("DELETE", "/me", A).status_code == 204
    assert stored() == []


@pytest.fixture
def earlier(db):
    """Moves an event back with all that people said about it, because nobody signs up for one that is over."""

    def move(event_id, by):
        for table in (Event, EventOccurrence, RecurrenceRule):
            its = table.id if table is Event else table.event_id
            row = {"start_datetime": table.start_datetime - by}
            if table is not RecurrenceRule:
                row["end_datetime"] = table.end_datetime - by
            db.query(table).filter(its == event_id).update(row)
        for table in (GoingDate, CheckIn):
            db.query(table).filter(table.event_id == event_id).update(
                {"day": table.day - by.days}
            )
        db.commit()

    return move


@pytest.mark.parametrize(("days", "is_named"), [(364, True), (366, False)])
def test_hosts_see_names_and_answers_for_a_year(
    api, db, asks, join, stored, page, earlier, days, is_named
):
    event_id = asks(spots=1)
    for user in (A, C):
        assert join(user, event_id, food="Vegan") == 204
    student = db.scalar(select(User.id).where(User.email == A["email"]))
    row = CheckIn(event_id=event_id, day=SOON, user_id=student, at=at(SOON))
    db.add(row)
    db.flush()
    earlier(event_id, timedelta(days=(SOON - date.today()).days + days))

    found = api("GET", f"/events/{event_id}/guests", BOB)
    assert (A["email"] in found.text) == ("Vegan" in found.text) == is_named
    counts = {"signed_up": 1, "waiting": 1, "here": 1, "of": 1}
    assert found.json.get("counts") == (None if is_named else counts)
    clean_up(db)
    db.commit()
    assert len(stored()) == (2 if is_named else 0)
    # What they went to stays theirs.
    assert page(event_id, user=A)["you"]["going"]


def test_an_answer_for_every_date_stays_until_the_last_is_old(
    db, api, asks, join, stored, earlier
):
    event_id = asks(weekly=True)
    assert join(A, event_id, food="Vegan") == 204
    assert join(C, event_id, SOON, food="None") == 204
    earlier(event_id, 54 * WEEK)
    first = SOON - 54 * WEEK
    old, recent = (
        api("GET", f"/events/{event_id}/guests?day={day}", BOB).json["guests"]
        for day in (first, first + 5 * WEEK)
    )
    assert (old, len(recent)) == (None, 1)
    clean_up(db)
    db.commit()
    assert stored() == [{"food": "Vegan"}]


def test_answers_stay_when_the_first_date_is_too_far_away_to_be_stored(
    db, asks, join, stored
):
    event_id = asks(weekly=True)
    assert join(A, event_id, food="Vegan") == 204
    assert join(C, event_id, SOON, food="None") == 204
    db.query(EventOccurrence).filter(EventOccurrence.event_id == event_id).delete()
    clean_up(db)
    db.commit()
    assert len(stored()) == 2
