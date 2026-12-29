import json
import logging
import os

from app.utils.address import without_secrets

log = logging.getLogger(__name__)


def get_sentry_dsn() -> str | None:
    """Governance stores every DSN Sentry issues for the key, so SENTRY_DSN can arrive as a JSON object."""
    value = (os.getenv("SENTRY_DSN") or "").strip()
    if not value.startswith("{"):
        return value or None
    return json.loads(value).get("public")


def _without_who(event, _hint):
    """Of the request only its method and address: a body can have a message, and a query the key of an event. Of an error not the row that the database quotes in it."""
    for error in event.get("exception", {}).get("values", ()):
        error["value"] = (error.get("value") or "").partition("DETAIL:")[0]
    if request := event.get("request"):
        address = without_secrets(request.get("url", "").partition("?")[0])
        event["request"] = {"method": request.get("method"), "url": address}
    return event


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
            before_send=_without_who,
        )
    except (BadDsn, ValueError):
        # The value is a credential, so leave it out of the log.
        log.error("SENTRY_DSN is not a valid DSN, errors will not be reported")
