"""What is the same for everyone is kept until something in it changes. Against Postgres, as the lists are."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session, sessionmaker

from app.api import request as kept
from app.api.campus import EVENTS
from app.models.models import AcademicDate, Organization
from app.services.warming import KEPT
from tests.api.conftest import ALICE


@pytest.fixture
def session_factory(engine):
    with engine.connect() as connection:
        transaction = connection.begin()
        yield sessionmaker(bind=connection, join_transaction_mode="create_savepoint")
        transaction.rollback()


@pytest.fixture
def clock(monkeypatch):
    """The time of the server, which a test can move, with nothing kept yet."""
    now = [1000.0]
    monkeypatch.setattr(kept, "_kept", {})
    monkeypatch.setattr(kept.time, "monotonic", lambda: now[0])
    return now


@pytest.fixture
def state(monkeypatch):
    """What the database says of its tables, which it only counts when a transaction ends."""
    now = [1]

    class Same:
        def one(self):
            return now

    execute = Session.execute

    def answer(self, statement, *args, **kwargs):
        asks = "pg_stat_user_tables" in str(statement)
        return Same() if asks else execute(self, statement, *args, **kwargs)

    monkeypatch.setattr(Session, "execute", answer)
    return now


@pytest.fixture
def look(client):
    """As warm_up() does, but one after the other, because there is only one connection here."""

    def look(path="/api/clubs"):
        assert client.get(path, environ_base={kept.RENEWS: True}).status_code == 200

    return look


@pytest.fixture
def clubs(client):
    return lambda: len(client.get("/api/clubs").get_json())


def test_an_answer_is_made_again_when_something_was_written(
    look, clubs, clock, state, db, org_factory
):
    look()
    org_factory(name="Chess", type="CLUB")
    db.commit()
    look()
    assert clubs() == 0
    state[0] += 1
    assert clubs() == 0
    look()
    assert clubs() == 1


def test_an_answer_is_made_again_when_something_in_it_is_over(
    look, client, clock, state, db, org_factory, event_factory, occurrence_factory
):
    now = datetime.now(timezone.utc)
    chess, go = (org_factory(name=name, type="CLUB") for name in ("Chess", "Go"))

    def meet(club):
        event = event_factory(org=club, start_datetime=now)
        occurrence_factory(event.id, now, length=timedelta(seconds=9))
        db.commit()

    meet(chess)
    look()
    # Not in the state, so that it says when the answer was made.
    meet(go)
    for seconds, number in ((8, 1), (2, 2)):
        clock[0] += seconds
        look()
        clubs = client.get("/api/clubs").get_json()
        assert sum(club["next"] is not None for club in clubs) == number


def test_nobody_gets_an_old_answer_when_nobody_looks_at_it_any_more(
    look, clubs, clock, state, db, org_factory
):
    look()
    org_factory(name="Chess", type="CLUB")
    db.commit()
    clock[0] += kept.ALONE - 1
    assert clubs() == 0
    clock[0] += 1
    assert clubs() == 1


def test_what_someone_signed_in_sees_is_not_kept(look, client, clock, bearer):
    signed_in = {path: client.get(path, headers=bearer(**ALICE)) for path in KEPT}
    assert not kept._kept
    for path in KEPT:
        look(path)
    assert len(kept._kept) >= len(KEPT)
    for path, answer in signed_in.items():
        assert client.get(path).get_json() == answer.get_json()


def test_the_database_counts_what_is_written(engine):
    """Also what is deleted, and not what is written elsewhere."""

    def count():
        with engine.begin() as connection:
            connection.execute(text("SELECT pg_stat_force_next_flush()"))
        with engine.connect() as connection:
            return connection.execute(select(*EVENTS)).one()

    def write(table, **values):
        with engine.begin() as connection:
            row = connection.execute(table.insert().values(**values).returning(table))
            key = next(iter(table.primary_key))
            id_ = row.mappings().one()[key]
        yield
        with engine.begin() as connection:
            connection.execute(table.delete().where(key == id_))
        yield

    before = count()
    for _ in write(AcademicDate.__table__, day=datetime.now(), name="Test"):
        assert count() == before
    for _ in write(Organization.__table__, name="Counted"):
        assert count() != before
        before = count()
