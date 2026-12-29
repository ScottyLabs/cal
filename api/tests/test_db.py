import pytest
from sqlalchemy import func, select, text

from app.models.models import AgentRun
from app.services import db as database
from app.services.db import get_session, only_reads, starts_to_write


def test_a_connection_that_is_gone_is_replaced(engine, monkeypatch):
    monkeypatch.setattr(database, "IDLE", 0)
    with engine.connect() as other:
        with get_session() as session:
            pid = session.scalar(select(func.pg_backend_pid()))
        other.execute(select(func.pg_terminate_backend(pid, 1000)))
        with get_session() as session:
            assert session.scalar(select(func.pg_backend_pid())) != pid


def test_a_request_that_only_reads_has_no_transaction(engine):
    # Two statements of one transaction start at the same time.
    now = text("SELECT now()")
    with get_session() as session:
        only_reads(session)
        assert session.scalar(now) != session.scalar(now)

        session.add(AgentRun(agent_version="x"))
        with pytest.raises(RuntimeError):
            session.flush()

        starts_to_write(session)
        assert session.scalar(now) == session.scalar(now)
        session.rollback()


def test_every_table_is_closed_to_the_public_address(engine):
    """Supabase opens each table without row level security to everyone. The API owns them, so it is not stopped."""
    with engine.connect() as connection:
        found = connection.scalars(
            text(
                "SELECT relname FROM pg_class WHERE relkind = 'r' AND NOT relrowsecurity"
                " AND relnamespace = 'public'::regnamespace"
            )
        )
        assert found.all() == []
