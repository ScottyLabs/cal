"""What a host asks people when they sign up, and what they said. An answer is in the row that says that they go, so it moves with that and is gone with it."""

import re
from datetime import date, datetime, timedelta, timezone
from typing import Any

from flask import abort
from sqlalchemy import (
    ARRAY,
    Date,
    Text,
    and_,
    cast,
    exists,
    null,
    or_,
    select,
    true,
    union_all,
    update,
)
from sqlalchemy.orm import Session

from app.models.models import (
    Event,
    EventOccurrence,
    GoingDate,
    RecurrenceRule,
    UserSavedEvent,
)

MAX_QUESTIONS = 3
MAX_QUESTION = 100
MAX_CHOICES = 8
MAX_CHOICE = 40
MAX_ANSWER = 200
# For so long after a date its hosts see who signed up and what they said.
NAMED_FOR = timedelta(days=365)

# {id of a question: what someone said}, a list where they could choose several
Answers = dict[str, str | list[str]]


def _is_text(value: Any, longest: int) -> bool:
    return isinstance(value, str) and 0 < len(value.strip()) <= longest


def _is_question(question: Any) -> bool:
    if not isinstance(question, dict):
        return False
    id_, choices = question.get("id"), question.get("choices")
    return (
        isinstance(id_, str)
        and re.fullmatch(r"[\w-]{1,40}", id_) is not None
        and _is_text(question.get("text"), MAX_QUESTION)
        and isinstance(question.get("required", False), bool)
        and isinstance(question.get("several", False), bool)
        and (
            choices is None
            or isinstance(choices, list)
            and 0 < len(choices) <= MAX_CHOICES
            and all(_is_text(choice, MAX_CHOICE) for choice in choices)
            and len({choice.strip() for choice in choices}) == len(choices)
        )
    )


def checked_questions(value: Any) -> list[dict] | None:
    """As they are stored: [{"id", "text", "choices", "several", "required"}]. Without `choices` people write what they want, and with `several` they can choose more than one. The `id` is made by who asks, and stays when the text changes, so that the answers do too."""
    if not isinstance(value, list) or len(value) > MAX_QUESTIONS:
        abort(400, f"questions must be a list of at most {MAX_QUESTIONS}")
    if not all(_is_question(question) for question in value):
        abort(400, "Invalid questions")
    if len({question["id"] for question in value}) < len(value):
        abort(400, "Each question needs an id of its own")
    return [
        {
            "id": question["id"],
            "text": question["text"].strip(),
            "choices": question.get("choices")
            and [choice.strip() for choice in question["choices"]],
            "several": bool(question.get("choices")) and question.get("several", False),
            "required": question.get("required", False),
        }
        for question in value
    ] or None


def _picks(said: Any) -> list[str]:
    """What someone said to one question, as a list."""
    picks = said if isinstance(said, list) else [said or ""]
    if not all(isinstance(pick, str) and len(pick) <= MAX_ANSWER for pick in picks):
        abort(400, f"An answer must be text of at most {MAX_ANSWER} characters")
    return list(dict.fromkeys(pick.strip() for pick in picks if pick.strip()))


def checked_answers(event: Event, value: Any, before: Answers) -> Answers:
    """Those to the questions of an event, which can have changed while someone was writing. What they said `before` stays an answer, also when it is no longer a choice."""
    if not isinstance(value, dict):
        abort(400, "answers must be an object")
    answers = {}
    for question in event.questions or []:
        id_, choices = question["id"], question["choices"]
        several = question.get("several", False)
        picks = _picks(value.get(id_))
        if not picks and question["required"]:
            abort(409, "This event has questions that need an answer")
        if len(picks) > 1 and not several:
            abort(409, "This event has questions with one answer")
        if choices and set(picks) - {*choices, *_picks(before.get(id_))}:
            abort(409, "This event has questions with other choices")
        if picks:
            answers[id_] = picks if several else picks[0]
    return answers


def load_said(
    db: Session, event: Event, day: date | None, user_id: int | None = None
) -> dict[int, Answers]:
    """What people said for this day, by user id. Whoever goes every time said it once for all dates, unless they said something else for this one."""

    def of(table):
        its = table.event_id == event.id
        return its if user_id is None else (its & (table.user_id == user_id))

    on_day = GoingDate.day == day if event.recurrence_rules else true()
    rows = db.execute(
        union_all(
            select(
                UserSavedEvent.user_id, UserSavedEvent.answers, cast(null(), Date)
            ).where(of(UserSavedEvent)),
            select(GoingDate.user_id, GoingDate.answers, GoingDate.day).where(
                of(GoingDate), GoingDate.going, on_day
            ),
        )
    ).all()
    said = {}
    for id_, answers, date_ in sorted(rows, key=lambda row: row[2] is not None):
        if answers is not None or id_ not in said:
            said[id_] = answers or {}
    return said


def save_said(
    db: Session, event: Event, day: date | None, user_id: int, answers: Answers
) -> None:
    """Of someone who goes on that day, or without one every time."""
    once = select(GoingDate).where(
        GoingDate.user_id == user_id, GoingDate.event_id == event.id, GoingDate.going
    )
    if event.recurrence_rules:
        once = once.where(GoingDate.day == day)
    row = db.scalar(once) or db.get(UserSavedEvent, (user_id, event.id))
    if row:
        row.answers = answers


def forget_said(db: Session, event: Event, before: list[dict] | None) -> None:
    """Call it after the questions changed: what was said to one that is gone goes too."""
    left = {question["id"] for question in event.questions or []}
    gone = [q["id"] for q in before or [] if q["id"] not in left]
    if not gone:
        return
    for table in (UserSavedEvent, GoingDate):
        db.execute(
            update(table)
            .where(table.event_id == event.id, table.answers.isnot(None))
            .values(answers=table.answers.op("-")(cast(gone, ARRAY(Text)))),
            execution_options={"synchronize_session": "fetch"},
        )


def forget_old(db: Session) -> None:
    """What was said about dates that are over for longer than NAMED_FOR. That someone was going stays, for themselves."""
    limit = datetime.now(timezone.utc) - NAMED_FOR
    for table in (UserSavedEvent, GoingDate):
        # Whoever goes every time said it once for all dates.
        is_over = and_(
            # Dates that are far away are not stored yet.
            exists().where(Event.id == table.event_id, Event.end_datetime < limit),
            ~exists().where(
                EventOccurrence.event_id == table.event_id,
                EventOccurrence.end_datetime >= limit,
            ),
        )
        if table is GoingDate:
            # The day of an event with one date can be from before it moved.
            repeats = exists().where(RecurrenceRule.event_id == table.event_id)
            is_over = or_(is_over, and_(repeats, table.day < limit.date()))
        db.execute(
            update(table)
            .where(table.answers.isnot(None), is_over)
            .values(answers=null()),
            execution_options={"synchronize_session": False},
        )
