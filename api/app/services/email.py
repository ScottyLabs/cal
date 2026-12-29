"""Sends emails. What has something to say puts them in a table, and a thread sends them every half minute.

Emails go out in production once all SETTINGS are there. In tests and development EMAIL_DIR is a folder that gets them instead. Otherwise email is off, and nothing is put in the table.
"""

import logging
import os
import smtplib
import ssl
import threading
import time
from collections.abc import Callable, Generator, Iterable
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.policy import SMTP
from email.utils import format_datetime, formataddr, parseaddr
from pathlib import Path
from typing import TypeVar

from itsdangerous import BadSignature, URLSafeSerializer
from sqlalchemy import and_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import BaseConfig
from app.emails.letter import Letter
from app.emails.words import api_url
from app.env import detect_env
from app.models.models import Email, User
from app.services.db import get_session

log = logging.getLogger(__name__)
Item = TypeVar("Item")

SETTINGS = (
    "EMAIL_FROM",
    "EMAIL_INBOX",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USERNAME",
    "SMTP_PASSWORD",
)
# The kinds that someone can turn off, with the column that says so.
SWITCHES = {
    "reminder": User.email_reminders,
    "week": User.email_week,
    "count": User.email_counts,
}

SECONDS_BETWEEN_CHECKS = 30
TIMEOUT = 30
BATCH = 20
# Longer than a batch can take. After it, another worker tries what this one left.
LEASE = timedelta(minutes=15)
# So long an email is tried again. Later it would be no news.
TRY_FOR = timedelta(hours=12)
LONGEST_PAUSE = timedelta(hours=1)

UNSENT = and_(Email.attempts == 0, Email.next_try.isnot(None))


# ---- Settings


def kinds() -> set[str]:
    """Those of the SWITCHES that are sent. Not every sending service allows a weekly email, so it has a setting of its own."""
    return SWITCHES.keys() - ({"week"} if os.getenv("EMAIL_WEEK") != "on" else set())


def is_on() -> bool:
    if os.getenv("EMAIL_DIR"):
        return True
    return detect_env() == "production" and all(map(os.getenv, SETTINGS))


def _switch_signer() -> URLSafeSerializer:
    return URLSafeSerializer(BaseConfig.SECRET_KEY, salt="unsubscribe")


def unsubscribe_url(user_id: int, kind: str) -> str:
    """Whoever has it can turn off this kind for this person, and nothing else."""
    token = _switch_signer().dumps([user_id, kind])
    return api_url(f"/emails/unsubscribe/{token}")


def read_unsubscribe(token: str) -> tuple[int, str] | None:
    try:
        user_id, kind = _switch_signer().loads(token)
    except BadSignature:
        return None
    return user_id, kind


# ---- Writing them


def to_send(
    letter: Letter,
    kind: str,
    key: str,
    *,
    user_id: int,
    event_id: int | None = None,
    facts: dict | None = None,
    ics: str | None = None,
) -> dict:
    """The columns of an Email."""
    return {
        "key": key,
        "kind": kind,
        "user_id": user_id,
        **letter.render(),
        "ics": ics,
        "event_id": event_id,
        "facts": facts or {},
        "next_try": datetime.now(timezone.utc),
    }


def written(
    db: Session, items: Iterable[Item], write: Callable[[Item], Iterable[dict]]
) -> Generator[tuple[Item, dict]]:
    """Each item with the emails that `write` makes of it. One that fails does not keep the others from theirs."""
    for item in items:
        try:
            with db.begin_nested():
                emails = list(write(item))
        except Exception:
            log.exception("An email could not be written")
        else:
            yield from ((item, email) for email in emails)


def queue(db: Session, emails: Iterable[dict]) -> None:
    """From to_send. One whose key was there before is left out."""
    rows = list(emails)
    if rows and is_on():
        db.execute(insert(Email).on_conflict_do_nothing(index_elements=["key"]), rows)


# ---- Sending them

Put = Callable[[Email, EmailMessage], None]


@contextmanager
def _open() -> Generator[Put]:
    """What sends one message to one person."""
    if folder := os.getenv("EMAIL_DIR"):
        Path(folder).mkdir(parents=True, exist_ok=True)

        def write(email: Email, message: EmailMessage) -> None:
            path = Path(folder, f"{email.id}-{email.kind}.eml")
            path.write_bytes(message.as_bytes())

        yield write
        return

    host, port = os.environ["SMTP_HOST"], int(os.environ["SMTP_PORT"])
    # Without a context of its own, smtplib does not check whose certificate it is.
    context = ssl.create_default_context()
    with smtplib.SMTP_SSL(host, port, timeout=TIMEOUT, context=context) as server:
        server.login(os.environ["SMTP_USERNAME"], os.environ["SMTP_PASSWORD"])

        def send(_: Email, message: EmailMessage) -> None:
            server.send_message(message)

        yield send


def _to_message(db: Session, email: Email) -> EmailMessage:
    # Not every server on the way takes more than ASCII.
    message = EmailMessage(SMTP.clone(cte_type="7bit"))
    name, sender = parseaddr(os.getenv("EMAIL_FROM", "events@localhost"))
    message["From"] = formataddr((name or "CMU Cal", sender))
    message["To"] = db.get_one(User, email.user_id).email
    message["Reply-To"] = email.facts.get("reply_to") or os.getenv(
        "EMAIL_INBOX", sender
    )
    message["Subject"] = email.subject
    message["Date"] = format_datetime(datetime.now(timezone.utc))
    if email.kind in SWITCHES:
        url = unsubscribe_url(email.user_id, email.kind)
        message["List-Unsubscribe"] = f"<{url}>"
        message["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    message.set_content(email.text)
    message.add_alternative(email.html, subtype="html")
    if email.ics:
        message.add_attachment(
            email.ics,
            subtype="calendar",
            params={"method": "PUBLISH"},
            filename="event.ics",
        )
    return message


def _claim(db: Session) -> list[Email]:
    """Those whose turn it is. Moving their next try first keeps the other workers off them."""
    now = datetime.now(timezone.utc)
    emails = db.scalars(
        select(Email)
        .where(Email.next_try <= now)
        .order_by(Email.next_try, Email.id)
        .limit(BATCH)
        .with_for_update(skip_locked=True)
    ).all()
    for email in emails:
        email.attempts += 1
        email.next_try = now + LEASE
    db.commit()
    return list(emails)


def _finish(email: Email) -> None:
    """That it was sent is kept, and what it said is not."""
    email.next_try, email.text, email.html, email.ics = None, "", "", None


def _is_permanent(error: Exception) -> bool:
    """Whether the same email would fail again."""
    if isinstance(error, smtplib.SMTPRecipientsRefused):
        return all(code >= 500 for code, _ in error.recipients.values())
    if isinstance(error, (smtplib.SMTPSenderRefused, smtplib.SMTPDataError)):
        return error.smtp_code >= 500
    if isinstance(error, smtplib.SMTPNotSupportedError):
        return True
    # The network, the password, or a server that is down. Not the email.
    return not isinstance(error, OSError)


def _failed(email: Email, error: Exception) -> None:
    now = datetime.now(timezone.utc)
    pause = min(timedelta(minutes=2 ** min(email.attempts, 10)), LONGEST_PAUSE)
    email.error = f"{type(error).__name__}: {error}"[:500]
    if _is_permanent(error) or now + pause > email.created_at + TRY_FOR:
        _finish(email)
        # Without the text of the error, which can have the address.
        log.error("Gave up on email %s: %s", email.id, type(error).__name__)
    else:
        email.next_try = now + pause
        log.warning("Email %s is tried again: %s", email.id, type(error).__name__)


def send_due(db: Session) -> None:
    while emails := _claim(db):
        left = list(emails)
        try:
            with _open() as put:
                while left:
                    email = left.pop(0)
                    try:
                        put(email, _to_message(db, email))
                    except Exception as error:
                        _failed(email, error)
                    else:
                        email.sent_at = datetime.now(timezone.utc)
                        email.error = None
                        _finish(email)
                    db.commit()
        except OSError as error:
            # There is no connection. The next round tries another one.
            for email in left:
                _failed(email, error)
            db.commit()
            return


def _keep_sending() -> None:
    # These write emails with this module.
    from app.services.evening_emails import tell_about_tomorrow
    from app.services.event_emails import mail_updates
    from app.services.week_email import tell_about_the_week

    while True:
        # One that fails does not keep the others from running.
        for job in (mail_updates, tell_about_tomorrow, tell_about_the_week, send_due):
            db = get_session()
            try:
                job(db)
                db.commit()
            except Exception:
                log.exception("%s failed", job.__name__)
            finally:
                db.close()
        time.sleep(SECONDS_BETWEEN_CHECKS)


def start_sending() -> None:
    if is_on():
        threading.Thread(target=_keep_sending, name="email", daemon=True).start()
    elif detect_env() == "production" and any(map(os.getenv, SETTINGS)):
        missing = [name for name in SETTINGS if not os.getenv(name)]
        log.error("No emails are sent. Missing: %s", ", ".join(missing))
