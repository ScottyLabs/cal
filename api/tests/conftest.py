# tests/conftest.py
import os

os.environ["APP_ENV"] = "test"
os.environ["ALLOW_TEST_DB"] = "1"

# create_app() refuses to start without Keycloak settings, and init_db() needs a
# URL. Tests that talk to a real database still override these from the environment; the auth tests (tests/api/auth) never connect to either.
NO_DATABASE = "postgresql://unused:unused@127.0.0.1:1/unused"
os.environ.setdefault("SUPABASE_DB_URL", NO_DATABASE)
os.environ.setdefault("KEYCLOAK_URL", "https://idp.example.test")
os.environ.setdefault("KEYCLOAK_REALM", "scottylabs")
os.environ.setdefault("OIDC_CLIENT_ID", "cal-test")
os.environ.setdefault("PROJECT_ADMIN_GROUP", "/projects/cal/admins")


import pytest
from sqlalchemy.orm import sessionmaker

from app import create_app
from app.services.db import init_db


# ---------- Flask App ----------
@pytest.fixture(scope="session")
def app():
    app = create_app()
    app.config["TESTING"] = True
    yield app


# ---------- Flask Test Client ----------
@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture(scope="session")
def engine(app):
    if os.environ["SUPABASE_DB_URL"] == NO_DATABASE:
        pytest.skip("needs a database, CI runs it")
    engine, _ = init_db()
    return engine


@pytest.fixture
def session_factory(engine):
    """Makes sessions on one connection to the migrated database, rolled back after the test."""
    with engine.connect() as connection:
        transaction = connection.begin()
        yield sessionmaker(
            bind=connection,
            autoflush=False,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        )
        transaction.rollback()


@pytest.fixture
def db(session_factory):
    with session_factory() as session:
        yield session


from tests.factories.admin_factory import *
from tests.factories.calendar_source_factory import *
from tests.factories.category_factory import *
from tests.factories.class_days_factory import *
from tests.factories.event_factory import *
from tests.factories.org_factory import *
from tests.factories.recurrence_rule_factory import *
from tests.factories.user_factory import *
