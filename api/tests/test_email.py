"""How emails leave, with a mail server that is only made up."""

import logging
import smtplib
from datetime import datetime, timedelta, timezone

import pytest

from app.emails.letter import Letter
from app.emails.words import When
from app.models.models import Email, User
from app.services import email as service
from app.services.email import LEASE, SETTINGS, TRY_FOR, queue, send_due, to_send
from app.utils.date import DEFAULT_TZ


@pytest.fixture
def settings(monkeypatch):
    monkeypatch.delenv("EMAIL_DIR", raising=False)
    monkeypatch.setenv("APP_ENV", "production")
    for name in SETTINGS:
        monkeypatch.setenv(name, f"{name.lower()}@cal.test")
    monkeypatch.setenv("SMTP_PORT", "465")
    return monkeypatch


class Server:
    """smtplib.SMTP_SSL. `answers`: an error for each address that has one."""

    def __init__(self):
        self.sent, self.answers, self.opened, self.down = [], {}, [], None

    def __call__(self, host, port, timeout, context):
        if self.down:
            raise self.down
        assert timeout and context.check_hostname
        self.opened.append((host, port))
        return self

    def __enter__(self):
        return self

    def __exit__(self, *_):
        pass

    def login(self, user, password):
        assert (user, password) == ("smtp_username@cal.test", "smtp_password@cal.test")

    def send_message(self, message):
        if error := self.answers.get(message["To"]):
            raise error
        self.sent.append(message)


@pytest.fixture
def server(settings):
    server = Server()
    settings.setattr(smtplib, "SMTP_SSL", server)
    return server


LETTER = Letter(subject="Hi", preview="", why="A test.", title="Hi")


@pytest.fixture
def put(db, user_factory):
    ids = {}

    def write(*names, **more):
        for name in names:
            if name not in ids:
                ids[name] = user_factory(email=f"{name}@x.test").id
        queue(
            db,
            [
                to_send(LETTER, "claim", name, user_id=ids[name], **more)
                for name in names
            ],
        )

    return write


@pytest.fixture
def state(db):
    def get(key):
        db.expire_all()
        return db.query(Email).filter_by(key=key).one()

    return get


def refused(name, code):
    address = f"{name}@x.test"
    return {address: smtplib.SMTPRecipientsRefused({address: (code, b"no")})}


# --- Whether there is email ---


def test_without_settings_nothing_is_written(db, settings, put, caplog):
    for name in SETTINGS:
        settings.delenv(name)
    put("a")
    assert db.query(Email).count() == 0
    settings.setattr(service.threading, "Thread", None)
    service.start_sending()
    assert caplog.text == ""


def test_with_some_settings_it_says_which_are_missing(db, settings, put, caplog):
    settings.delenv("SMTP_HOST")
    # secretspec gives an empty one for a secret that is not there.
    settings.setenv("SMTP_PASSWORD", "")
    settings.setattr(service.threading, "Thread", None)
    service.start_sending()
    [record] = caplog.records
    assert record.levelno == logging.ERROR
    assert record.message.endswith("Missing: SMTP_HOST, SMTP_PASSWORD")
    assert "@cal.test" not in caplog.text
    put("a")
    assert db.query(Email).count() == 0


def test_only_production_sends(db, settings, put):
    settings.setenv("APP_ENV", "development")
    settings.setattr(service.threading, "Thread", None)
    service.start_sending()
    put("a")
    assert db.query(Email).count() == 0


# --- Sending ---


def test_each_person_gets_a_message_of_their_own(db, server, put):
    put("a", "b")
    put("a")
    send_due(db)
    assert [m["To"] for m in server.sent] == ["a@x.test", "b@x.test"]
    assert server.opened == [("smtp_host@cal.test", 465)]
    message = server.sent[0]
    assert message["From"] == "CMU Cal <email_from@cal.test>"
    assert message["Reply-To"] == "email_inbox@cal.test"
    # The mail service adds its own.
    assert message["Message-ID"] is None
    send_due(db)
    assert len(server.sent) == 2


def test_a_permanent_error_ends_it_and_others_go_on(db, server, put, state, caplog):
    put("a", "b")
    server.answers = refused("a", 550)
    send_due(db)
    assert [m["To"] for m in server.sent] == ["b@x.test"]
    email = state("a")
    assert (email.next_try, email.sent_at, email.attempts) == (None, None, 1)
    assert "550" in email.error
    assert "a@x.test" not in caplog.text


@pytest.mark.parametrize(
    "error",
    [
        refused("a", 451)["a@x.test"],
        smtplib.SMTPDataError(451, b"over quota"),
        smtplib.SMTPServerDisconnected("gone"),
        TimeoutError(),
    ],
)
def test_a_temporary_error_is_tried_again_with_growing_pauses(
    db, server, put, state, error
):
    put("a")
    server.answers = {"a@x.test": error}
    pauses = []
    for _ in range(8):
        before = datetime.now(timezone.utc)
        send_due(db)
        email = state("a")
        pauses.append(round((email.next_try - before).total_seconds() / 60))
        email.next_try = before
        db.commit()
    assert pauses == [2, 4, 8, 16, 32, 60, 60, 60]

    server.answers = {}
    send_due(db)
    email = state("a")
    assert email.sent_at and email.error is None


def test_after_some_hours_it_is_given_up(db, server, put, state):
    put("a")
    server.answers = refused("a", 451)
    state("a").created_at -= TRY_FOR
    db.commit()
    send_due(db)
    email = state("a")
    assert (email.next_try, email.sent_at) == (None, None)


@pytest.mark.parametrize(
    "error",
    [ConnectionRefusedError(), smtplib.SMTPAuthenticationError(535, b"wrong")],
)
def test_a_server_that_is_down_is_not_the_fault_of_an_email(
    db, server, put, state, error
):
    put("a", "b")
    server.down = error
    send_due(db)
    for key in ("a", "b"):
        assert state(key).next_try > datetime.now(timezone.utc)
    server.down = None
    db.query(Email).update({"next_try": datetime.now(timezone.utc)})
    db.commit()
    send_due(db)
    assert len(server.sent) == 2


def test_what_is_held_or_taken_by_another_worker_stays(db, server, put, state):
    put("held", hold=timedelta(minutes=5))
    put("taken")
    state("taken").next_try += LEASE
    db.commit()
    send_due(db)
    assert server.sent == []


def test_two_workers_take_different_ones(engine, server):
    """Really commits, because the lock has to be seen by another connection."""
    from sqlalchemy.orm import Session

    with Session(engine) as one, Session(engine) as other:
        try:
            users = [User(email=f"{key}@x.test") for key in ("a", "b")]
            one.add_all(users)
            one.flush()
            queue(
                one,
                [
                    to_send(LETTER, "claim", user.email[0], user_id=user.id)
                    for user in users
                ],
            )
            one.commit()
            first = one.query(Email).filter_by(key="a").with_for_update().one()
            send_due(other)
            assert [m["To"] for m in server.sent] == ["b@x.test"]
            assert first.sent_at is None
        finally:
            one.rollback()
            one.query(User).filter(User.email.like("%@x.test")).delete()
            one.commit()


# --- Words ---


@pytest.mark.parametrize(
    "start, end, all_day, said",
    [
        ("01-22 19:00", "01-22 21:00", False, "Friday, January 22, 7 - 9 PM"),
        ("01-22 11:30", "01-22 13:00", False, "Friday, January 22, 11:30 AM - 1 PM"),
        ("01-22 22:00", "01-23 01:00", False, "Friday, January 22, 10 PM - 1 AM"),
        ("01-22 12:00", "01-22 12:00", False, "Friday, January 22, 12 PM"),
        ("01-22 17:00", "01-24 15:00", False, "Fri, Jan 22, 5 PM - Sun, Jan 24, 3 PM"),
        ("01-22 00:00", "01-23 00:00", True, "Friday, January 22"),
        ("01-22 00:00", "01-22 00:00", True, "Friday, January 22"),
        ("01-22 00:00", "01-24 00:00", True, "Fri, Jan 22 - Sat, Jan 23"),
    ],
)
def test_when_it_is(start, end, all_day, said):
    first, last = (
        datetime.strptime(f"2027-{at}", "%Y-%m-%d %H:%M").replace(tzinfo=DEFAULT_TZ)
        for at in (start, end)
    )
    assert str(When(first, last, all_day)) == said


def test_another_clock_is_named():
    from zoneinfo import ZoneInfo

    start = datetime(2027, 1, 22, 19, tzinfo=ZoneInfo("Asia/Qatar"))
    said = str(When(start, start + timedelta(hours=1), False))
    assert said == "Friday, January 22, 7 - 8 PM (Qatar time)"
