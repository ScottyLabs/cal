"""Request authentication against ScottyLabs Keycloak.

Identity comes from exactly one place: a Keycloak access token sent as
`Authorization: Bearer <token>`. The token's signature is checked against the
realm JWKS, and its issuer, expiry and authorized party (`azp`, the OIDC
client) are checked before any claim is trusted. Nothing the client sends in a
header, query string or body is ever used to decide who the caller is.

`authenticate_request` runs as a before_request hook on every request. Routes
are protected by default; a route opts out with `@public`, and on a public
route a valid token is still honoured so the response can be personalised.

The first time a Keycloak account is seen it is linked to an existing users
row by email (users that signed in with Clerk, or were pre-created by
bulk_create_admins), otherwise a new row is created. See `resolve_user`.
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import secrets
from collections.abc import Iterable
from typing import Optional

import jwt
from flask import current_app, g, jsonify, request
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.exc import IntegrityError

from app.models.models import (
    Admin,
    DeletedAccount,
    Event,
    EventHost,
    GoingDate,
    Update,
    User,
    UserSavedEvent,
)
from app.services.db import starts_to_write

log = logging.getLogger(__name__)

# Keycloak signs access tokens with the realm's RS256 key. Pinning the algorithm list keeps `alg: none` and HMAC key-confusion tokens out.
ALGORITHMS = ["RS256"]
LEEWAY_SECONDS = 30

CMU_EMAIL_DOMAINS = ("andrew.cmu.edu", "cmu.edu")
ANDREW_DOMAIN = "andrew.cmu.edu"
# The realm username of a CMU login is the Andrew ID (the localpart of the CMU
# UPN, same as LDAP uid).
_ANDREW_ID = re.compile(r"^[a-z0-9]+$")


# The web app signs the person out when it reads this.
ACCOUNT_DELETED = "This account was deleted"
# The server of the web app sends it once, right after someone signed in.
JUST_SIGNED_IN = "X-Just-Signed-In"


class AuthError(Exception):
    def __init__(self, message: str, status: int = 401):
        super().__init__(message)
        self.message = message
        self.status = status


class TokenVerifier:
    def __init__(self, issuer: str, client_id: str, admin_group: Optional[str] = None):
        self.issuer = issuer
        self.client_id = client_id
        self.admin_group = admin_group
        # Caches the realm's signing keys and refetches when Keycloak rotates.
        # Cloudflare in front of idp.scottylabs.org rejects urllib's default
        # User-Agent with 403, so send our own.
        self.jwks = jwt.PyJWKClient(
            f"{issuer}/protocol/openid-connect/certs",
            cache_keys=True,
            lifespan=3600,
            timeout=5,
            headers={"User-Agent": "cmucal-api/1.0"},
        )

    @classmethod
    def from_env(cls, env) -> "TokenVerifier":
        url, realm, client_id = (
            (env.get(name) or "").strip()
            for name in ("KEYCLOAK_URL", "KEYCLOAK_REALM", "OIDC_CLIENT_ID")
        )
        if not (url and realm and client_id):
            raise RuntimeError(
                "Keycloak auth is not configured; set KEYCLOAK_URL, "
                "KEYCLOAK_REALM and OIDC_CLIENT_ID"
            )
        return cls(
            f"{url.rstrip('/')}/realms/{realm}",
            client_id,
            (env.get("PROJECT_ADMIN_GROUP") or "").strip() or None,
        )

    def verify(self, token: str) -> dict:
        try:
            key = self.jwks.get_signing_key_from_jwt(token).key
        except jwt.PyJWKClientConnectionError:
            raise AuthError("Unable to verify tokens right now", status=503)
        except jwt.PyJWTError as e:
            raise AuthError(f"Invalid token: {e}")
        try:
            claims = jwt.decode(
                token,
                key,
                algorithms=ALGORITHMS,
                issuer=self.issuer,
                leeway=LEEWAY_SECONDS,
                options={
                    "require": ["exp", "iat", "iss", "sub"],
                    # Keycloak access tokens name the resource server (usually "account") in aud and the client in azp; checked below.
                    "verify_aud": False,
                },
            )
        except jwt.ExpiredSignatureError:
            raise AuthError("Token expired")
        except jwt.PyJWTError as e:
            raise AuthError(f"Invalid token: {e}")

        aud = claims.get("aud")
        audiences = [aud] if isinstance(aud, str) else list(aud or [])
        if claims.get("azp") != self.client_id and self.client_id not in audiences:
            raise AuthError("Token was not issued to this client")
        # ID and refresh tokens are signed by the same realm; only accept access tokens as bearer credentials.
        if claims.get("typ", "Bearer") != "Bearer":
            raise AuthError("Not an access token")
        if not isinstance(claims.get("sub"), str) or not claims["sub"]:
            raise AuthError("Token has no subject")
        return claims


def _claim_str(claims: dict, name: str) -> Optional[str]:
    value = claims.get(name)
    return value.strip() if isinstance(value, str) and value.strip() else None


def _is_cmu_email(email: str) -> bool:
    return email.rsplit("@", 1)[-1] in CMU_EMAIL_DOMAINS


def _andrew_id(claims: dict) -> Optional[str]:
    """The Andrew ID from preferred_username, bare or as an @andrew.cmu.edu UPN."""
    username = (_claim_str(claims, "preferred_username") or "").lower()
    if "@" in username:
        local, domain = username.rsplit("@", 1)
        return local if domain == ANDREW_DOMAIN and _ANDREW_ID.match(local) else None
    return username if _ANDREW_ID.match(username) else None


def _linkable_emails(claims: dict) -> list[str]:
    """Emails this token may claim an existing users row by, most specific first.

    Every account in the scottylabs realm is created by the CMU login: the
    other identity providers (cmu-dev, slack, google, cmu-saml) are link-only,
    the CMU provider only admits @andrew.cmu.edu principals and auto-links
    CMU's LDAP directory, and users cannot edit their username or email. So
    preferred_username is the Andrew ID and `email` is CMU's directory address.
    Keycloak leaves email_verified false for these accounts, so it is not
    consulted; like the other ScottyLabs services, identity rests on the realm.

    The directory address can be an alias (first.last@cmu.edu) while
    Clerk-era rows and bulk_create_admins placeholders use the Andrew UPN, so
    both are offered. Only CMU addresses are ever used to link.
    """
    emails = []
    email = (_claim_str(claims, "email") or "").lower()
    if email and "@" in email and _is_cmu_email(email):
        emails.append(email)
    andrew_id = _andrew_id(claims)
    if andrew_id:
        upn = f"{andrew_id}@{ANDREW_DOMAIN}"
        if upn not in emails:
            emails.append(upn)
    return emails


def hash_of(sub: str) -> str:
    """What is kept of an account that was deleted."""
    return hashlib.sha256(sub.encode()).hexdigest()


def resolve_user(db, claims: dict, is_new_session: bool = False) -> User:
    """Map verified claims to a users row, linking or creating it on first sight. One that was deleted is only made again for someone who just signed in: a token does not say that, because Keycloak gives a new one to every device that still has a session."""
    sub = claims["sub"]
    user = db.query(User).filter(User.oidc_sub == sub).one_or_none()
    if user is not None:
        _learn_andrew_id(db, user, claims)
        return user

    starts_to_write(db)
    if gone := db.get(DeletedAccount, hash_of(sub)):
        if not is_new_session:
            raise AuthError(ACCOUNT_DELETED)
        db.delete(gone)
    emails = _linkable_emails(claims)
    if not emails:
        raise AuthError("Your account has no CMU identity to sign in with", status=403)

    candidates = (
        db.query(User)
        .filter(func.lower(func.trim(User.email)).in_(emails))
        .order_by(User.created_at.asc(), User.id.asc())
        .all()
    )
    # Prefer the claimed email over the username fallback, then the oldest row (the same row get_user_by_email and bulk_create_admins would pick).
    candidates.sort(key=lambda u: emails.index((u.email or "").strip().lower()))
    for candidate in candidates:
        # A parallel first request linked this account after the lookup above.
        if candidate.oidc_sub == sub:
            return candidate
    unlinked = [u for u in candidates if u.oidc_sub is None]

    if unlinked:
        user = unlinked[0]
        user.oidc_sub = sub
        user.fname = user.fname or _claim_str(claims, "given_name")
        user.lname = user.lname or _claim_str(claims, "family_name")
        log.info("Linked users.id=%s to a Keycloak account on first login", user.id)
    elif candidates:
        # Every row with this email already belongs to another Keycloak account. Refuse rather than guess; this needs a human to look at it.
        log.warning(
            "Keycloak login for an email already linked to another account "
            "(users.id=%s)",
            candidates[0].id,
        )
        raise AuthError("This email is already linked to another account", status=409)
    else:
        user = User(
            email=emails[0],
            fname=_claim_str(claims, "given_name"),
            lname=_claim_str(claims, "family_name"),
            oidc_sub=sub,
        )
        log.info("Created a user for a new Keycloak account")

    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # A concurrent first request for the same account won the race.
        db.rollback()
        user = db.query(User).filter(User.oidc_sub == sub).one_or_none()
        if user is None:
            raise
    _learn_andrew_id(db, user, claims)
    return user


def _learn_andrew_id(db, user: User, claims: dict) -> None:
    """Clubs add people by their Andrew ID. Before it was known here, someone with an alias got a second account for that, whose access is theirs."""
    andrew_id = _andrew_id(claims)
    if not andrew_id or user.andrew_id == andrew_id:
        return
    starts_to_write(db)
    try:
        user.andrew_id = andrew_id
        runs = {
            org_id for (org_id,) in db.query(Admin.org_id).filter_by(user_id=user.id)
        }
        for access in (
            db.query(Admin)
            .join(User, User.id == Admin.user_id)
            .filter(
                User.id != user.id,
                User.oidc_sub.is_(None),
                func.lower(func.trim(User.email)) == f"{andrew_id}@{ANDREW_DOMAIN}",
            )
        ):
            if access.org_id in runs:
                db.delete(access)
            else:
                access.user_id = user.id
        # Who has no account hears of nothing, so they were not told that they were asked.
        for asked in db.query(EventHost).filter_by(andrew_id=andrew_id, agreed=False):
            db.add(Update(kind="host", user_id=user.id, event_id=asked.event_id))
        db.commit()
    except IntegrityError:
        # Another request just did the same, or the ID belongs to another account.
        db.rollback()
        log.warning("Could not save the Andrew ID of users.id=%s", user.id)


def public(view):
    """Allow a route to be called without a token."""
    view._auth_public = True
    return view


def _bearer_token() -> Optional[str]:
    header = request.headers.get("Authorization")
    if header is None:
        return None
    scheme, _, token = header.strip().partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AuthError("Authorization header must be 'Bearer <token>'")
    return token.strip()


def _auth_error_response(err: AuthError):
    resp = jsonify({"error": err.message})
    resp.status_code = err.status
    if err.status == 401:
        resp.headers["WWW-Authenticate"] = 'Bearer error="invalid_token"'
    return resp


def authenticate_request():
    g.user = None
    g.claims = None
    g.is_site_admin = False

    # CORS preflights carry no credentials by design.
    if request.method == "OPTIONS":
        return None
    view = (
        current_app.view_functions.get(request.endpoint) if request.endpoint else None
    )
    if view is None:
        return None  # let Flask produce its 404/405

    try:
        token = _bearer_token()
        if token is None:
            if getattr(view, "_auth_public", False):
                return None
            raise AuthError("Authentication required")

        verifier: TokenVerifier = current_app.extensions["token_verifier"]
        # An invalid or expired token is still a 401, even on public routes:
        # that is the web client's cue to refresh and retry.
        claims = verifier.verify(token)
        try:
            is_new_session = request.headers.get(JUST_SIGNED_IN) is not None
            g.user = resolve_user(g.db, claims, is_new_session)
        except AuthError as err:
            # A valid token that maps to no user must not blank the whole app:
            # public routes fall back to the anonymous view.
            if getattr(view, "_auth_public", False):
                log.warning("Serving public route anonymously: %s", err)
                g.user = None
                return None
            raise
        g.claims = claims
        admin_group = verifier.admin_group
        groups = claims.get("groups") or []
        g.is_site_admin = bool(admin_group) and admin_group in groups
    except AuthError as err:
        return _auth_error_response(err)
    return None


def init_auth(app, verifier: Optional[TokenVerifier] = None, env=None) -> None:
    env = os.environ if env is None else env
    if verifier is None:
        verifier = TokenVerifier.from_env(env)
    app.extensions["token_verifier"] = verifier
    app.before_request(authenticate_request)


def current_user() -> Optional[User]:
    """The caller, on a route that anyone may call."""
    return g.get("user")


def me() -> User:
    """The caller, on every other route."""
    return g.user


def forbidden(message: str = "You do not have permission to do that"):
    return jsonify({"error": message}), 403


def is_site_admin() -> bool:
    """Member of PROJECT_ADMIN_GROUP (ScottyLabs cal admins) in Keycloak."""
    return bool(g.get("is_site_admin"))


def org_admin_record(db, org_id) -> Optional[Admin]:
    user = current_user()
    if user is None or org_id is None:
        return None
    try:
        org_id = int(org_id)
    except (TypeError, ValueError):
        return None
    return (
        db.query(Admin).filter(Admin.org_id == org_id, Admin.user_id == user.id).first()
    )


ORG_ROLES = ("admin", "manager")


def is_org_member(db, org_id) -> bool:
    """Site admin, or holds any admin/manager row in the org."""
    if is_site_admin():
        return True
    admin = org_admin_record(db, org_id)
    return admin is not None and admin.role in ORG_ROLES


def can_manage_org(db, org_id) -> bool:
    """Org-wide control: its admins, categories, and deleting it.

    Site admin, or an admin of the whole org. A manager, or an admin of one
    category, edits events and linked calendars, and could otherwise widen
    their own access.
    """
    if is_site_admin():
        return True
    admin = org_admin_record(db, org_id)
    return admin is not None and admin.role == "admin" and admin.category_id is None


def can_edit_category(db, org_id, category_id) -> bool:
    """Events and iCal sources in one category of an org: those who run it, and site admins."""
    return is_site_admin() or runs_category(db, org_id, category_id)


def runs_category(db, org_id, category_id) -> bool:
    """An org-wide admin/manager, or one scoped to this category.

    This matches the manager dashboard, where `category_id: null` means the
    whole org.
    """
    admin = org_admin_record(db, org_id)
    if admin is None or admin.role not in ORG_ROLES:
        return False
    if admin.category_id is None:
        return True
    try:
        return category_id is not None and int(category_id) == admin.category_id
    except (TypeError, ValueError):
        return False


def runs_event(db, event: Event) -> bool:
    """Whether the caller is one of those who hold it. Of the second host, everyone who runs all of it."""
    second = event.second
    return runs_category(db, event.org_id, event.category_id) or (
        second is not None and second.agreed and runs_category(db, second.org_id, None)
    )


def holds(runs: dict[int, int | None], event: Event) -> bool:
    """As runs_event, for someone who runs these: Going has them."""
    second = event.second
    return runs.get(event.org_id, 0) in (None, event.category_id) or (
        second is not None and second.agreed and runs.get(second.org_id, 0) is None
    )


def can_edit_event(db, event: Event) -> bool:
    return is_site_admin() or runs_event(db, event)


def can_answer_for(db, second: EventHost) -> bool:
    """Whether the caller can agree that the second host of an event holds it. Nobody but themselves for a person."""
    if second.andrew_id:
        user = current_user()
        return user is not None and user.andrew_id == second.andrew_id
    return is_site_admin() or runs_category(db, second.org_id, None)


def can_open(db, event: Event, key: str | None) -> bool:
    """Whether the caller may see an event. One that is only for people with the link is there for whoever has its key, can edit it, is asked to hold it, or goes."""
    if event.is_listed or has_key(event.link_key, key):
        return True
    user = current_user()
    if user is None:
        return False
    goes = select(
        or_(
            exists().where(
                UserSavedEvent.user_id == user.id, UserSavedEvent.event_id == event.id
            ),
            exists().where(
                GoingDate.user_id == user.id,
                GoingDate.event_id == event.id,
                GoingDate.going,
            ),
        )
    )
    return (
        can_edit_event(db, event)
        or (event.second is not None and can_answer_for(db, event.second))
        or db.scalar(goes)
    )


def has_key(wanted: str | None, key: str | None) -> bool:
    return bool(wanted and key) and secrets.compare_digest(
        str(wanted).encode(), str(key).encode()
    )


def is_run_by_admin():
    """As runs_event, in a query with an Event and an Admin."""
    of_first = and_(
        Admin.org_id == Event.org_id,
        or_(Admin.category_id.is_(None), Admin.category_id == Event.category_id),
    )
    second = (
        exists()
        .where(
            EventHost.event_id == Event.id,
            EventHost.org_id == Admin.org_id,
            EventHost.agreed,
        )
        .correlate(Event, Admin)
    )
    return and_(
        Admin.role.in_(ORG_ROLES),
        or_(of_first, and_(Admin.category_id.is_(None), second)),
    )


def listed_for(user: Optional[User] = None, known: Iterable[int] = ()):
    """Whether an event may be on a list. One that is only for people with the link is there just for `user`, if they hold it, or if it is one of the `known` that they go to."""
    if user is None:
        return Event.is_listed
    runs = exists().where(Admin.user_id == user.id, is_run_by_admin()).correlate(Event)
    return or_(Event.is_listed, Event.id.in_(known), runs)
