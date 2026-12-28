# Initializes the Flask app, database, and Keycloak bearer-token authentication.
import logging
import os

from flask import Flask, g, request
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

from app.env import load_env
from app.services.db import get_session, init_db, only_reads

log = logging.getLogger(__name__)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

ENV = load_env()

from app.api.request import Number, check_address
from app.config import DevelopmentConfig, ProductionConfig, TestingConfig
from app.sentry import init_sentry


def create_app():
    # Governance writes SENTRY_DSN for the prod profile only, so dev, CI and tests run without it and never report.
    init_sentry(ENV)
    if ENV == "production" and not os.getenv("SECRET_KEY"):
        log.error("SECRET_KEY is not set, so every restart ends the Google sessions")

    app = Flask(__name__)
    app.url_map.strict_slashes = False
    app.url_map.converters["int"] = Number
    app.before_request(check_address)

    if ENV == "production":
        app.config.from_object(ProductionConfig)
    elif ENV == "test":
        app.config.from_object(TestingConfig)
    else:
        app.config.from_object(DevelopmentConfig)
    # Kennel's Caddy is in front of it.
    app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1)  # ty: ignore[invalid-assignment]

    init_db()

    @app.before_request
    def open_db():
        g.db = get_session()
        if request.method in ("GET", "HEAD"):
            only_reads(g.db)

    # Registered after open_db: before_request hooks run in order, and authentication needs the session to look up the caller.
    if not os.getenv("ALEMBIC_RUNNING"):
        from app.utils.auth import init_auth

        init_auth(app)

    @app.after_request
    def say_what_it_is(response):
        """Nothing that the API sends is a page with something in it, but the one to unsubscribe, which has rules of its own."""
        rules = {
            "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer",
            "Strict-Transport-Security": "max-age=31536000",
        }
        for name, rule in rules.items():
            response.headers.setdefault(name, rule)
        return response

    @app.teardown_request
    def close_db(exc):
        db = g.pop("db", None)
        if db:
            if exc:
                db.rollback()
            db.close()

    if not os.getenv("ALEMBIC_RUNNING"):  # skip during Alembic
        from flask_cors import CORS

        from app.api.base import base_bp
        from app.api.calendar import calendar_bp
        from app.api.calendars import calendars_bp
        from app.api.campus import campus_bp
        from app.api.claims import claims_bp
        from app.api.door import door_bp
        from app.api.emails import emails_bp
        from app.api.events import events_bp
        from app.api.feeds import feeds_bp
        from app.api.google import google_bp
        from app.api.guests import guests_bp
        from app.api.hosts import hosts_bp
        from app.api.me import me_bp
        from app.api.organizations import orgs_bp
        from app.api.people import people_bp
        from app.api.pictures import pictures_bp
        from app.api.places import places_bp
        from app.api.plans import plans_bp
        from app.api.request import say_why
        from app.api.scans import scans_bp
        from app.api.schedules import schedules_bp
        from app.api.search import search_bp
        from app.api.updates import updates_bp

        origins = [
            o.strip()
            for o in os.getenv(
                "CORS_ALLOWED_ORIGINS",
                "http://localhost:3000,https://cmucal.com",
            ).split(",")
        ]
        app.config["CORS_ORIGINS"] = origins

        CORS(
            app,
            resources={
                r"/api/*": {
                    "origins": origins,
                    "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                    "allow_headers": ["Content-Type", "Authorization"],
                    # Lets the web client tell an expired token (retry after a refresh) from other 401s.
                    "expose_headers": ["WWW-Authenticate"],
                    # Without it, a browser asks before nearly every request of someone who is signed in.
                    "max_age": 3600,
                }
            },
            supports_credentials=True,
        )

        app.register_error_handler(HTTPException, say_why)
        app.register_blueprint(base_bp)
        for blueprint in (
            calendar_bp,
            calendars_bp,
            campus_bp,
            claims_bp,
            door_bp,
            emails_bp,
            events_bp,
            feeds_bp,
            google_bp,
            guests_bp,
            hosts_bp,
            me_bp,
            orgs_bp,
            people_bp,
            pictures_bp,
            places_bp,
            plans_bp,
            scans_bp,
            schedules_bp,
            search_bp,
            updates_bp,
        ):
            app.register_blueprint(blueprint, url_prefix="/api")

    return app
