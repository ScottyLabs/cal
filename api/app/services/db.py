import os
import time

import psycopg2
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.exc import DisconnectionError
from sqlalchemy.orm import Session, declarative_base, sessionmaker

Base = declarative_base()

# A connection that nobody used for so many seconds may be gone, so it is asked first.
IDLE = 60

_engine = None
_reader = None
_SessionLocal = None


def init_db():
    global _engine, _reader, _SessionLocal

    if _engine is not None:
        return _engine, _SessionLocal

    is_pytest = os.getenv("PYTEST_CURRENT_TEST") is not None
    allow_test_db = os.getenv("ALLOW_TEST_DB") == "1"

    if is_pytest and not allow_test_db:
        raise RuntimeError(
            "Pytest detected but ALLOW_TEST_DB is not set. "
            "Refusing to connect to database."
        )

    _engine = _connect()
    # With connections of its own, because changing one there and back is a trip too.
    _reader = _connect(isolation_level="AUTOCOMMIT")
    _SessionLocal = sessionmaker(bind=_engine, autoflush=False, expire_on_commit=False)

    return _engine, _SessionLocal


def _connect(**options) -> Engine:
    # The connection used last is used next, so that few of them are ever idle.
    engine = create_engine(
        os.environ["SUPABASE_DB_URL"],
        pool_use_lifo=True,
        # An error goes to the log and to Sentry, with what people wrote in it.
        hide_parameters=True,
        **options,
    )
    event.listen(engine, "checkin", _was_used)
    event.listen(engine, "checkout", _is_there)
    return engine


def _was_used(_connection, record) -> None:
    record.info["used"] = time.monotonic()


def _is_there(connection, record, _proxy) -> None:
    now = time.monotonic()
    if now - record.info.get("used", now) >= IDLE:
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
            connection.rollback()
        except psycopg2.Error as error:
            # The pool then opens another one.
            raise DisconnectionError from error


def get_session() -> Session:
    if _SessionLocal is None:
        raise RuntimeError("DB not initialized. Call init_db() first.")
    return _SessionLocal()


# The database is 20 ms away, and a transaction takes two more trips there. A request that only reads has none.


def only_reads(db: Session) -> None:
    db.info["only_reads"] = True
    if db.bind is _engine:
        db.bind = _reader


def starts_to_write(db: Session) -> None:
    """For what may have to write in any request. What was loaded before stays."""
    if db.info.pop("only_reads", False):
        db.commit()
        if db.bind is _reader:
            db.bind = _engine


@event.listens_for(Session, "before_flush")
def _refuse(db: Session, *_) -> None:
    if "only_reads" in db.info:
        raise RuntimeError("This request only reads. Call starts_to_write() first")
