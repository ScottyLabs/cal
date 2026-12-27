import json
import logging
import os

log = logging.getLogger(__name__)


def get_sentry_dsn() -> str | None:
    """Governance stores every DSN Sentry issues for the key, so SENTRY_DSN can arrive as a JSON object."""
    value = (os.getenv("SENTRY_DSN") or "").strip()
    if not value.startswith("{"):
        return value or None
    return json.loads(value).get("public")


def init_sentry(environment: str) -> None:
    """Turns on error reporting. A bad DSN is logged, since it must not keep the API from starting."""
    if not os.getenv("SENTRY_DSN"):
        return

    import sentry_sdk
    from sentry_sdk.integrations.flask import FlaskIntegration
    from sentry_sdk.utils import BadDsn

    try:
        sentry_sdk.init(
            dsn=get_sentry_dsn(),
            environment=environment,
            release=os.getenv("COMMIT_HASH"),
            integrations=[FlaskIntegration()],
            send_default_pii=False,
            # They can be tokens: of a person's Google account, or of ours.
            include_local_variables=False,
        )
    except (BadDsn, ValueError):
        # The value is a credential, so leave it out of the log.
        log.error("SENTRY_DSN is not a valid DSN, errors will not be reported")
