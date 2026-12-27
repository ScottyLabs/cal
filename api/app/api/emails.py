"""Which emails someone gets."""

from flask import Blueprint, Response, abort, g, jsonify, request

from app.api.request import body
from app.emails.letter import TEMPLATES
from app.models.models import User
from app.services.email import SWITCHES, is_on, kinds, read_unsubscribe
from app.utils.auth import me, public

emails_bp = Blueprint("emails", __name__)

# What each is called in the app.
NAMES = {"reminders": "reminder", "week": "week", "counts": "count"}
ABOUT = {
    "reminder": "event reminders",
    "week": "the weekly email",
    "count": "sign-up emails for your events",
}


def _wanted(user: User) -> dict[str, bool]:
    wanted = {
        name: getattr(user, SWITCHES[kind].key)
        for name, kind in NAMES.items()
        if kind in kinds()
    }
    return {**wanted, "is_on": is_on()}


@emails_bp.get("/me/emails")
def get_my_emails():
    """The kinds that can be turned off: {"reminders", "week", "counts"}, without "week" while that is not sent. The others are about something the person asked for. `is_on`: whether any email is sent at all."""
    return jsonify(_wanted(me()))


@emails_bp.patch("/me/emails")
def update_my_emails():
    """Any of them, as true or false"""
    data = body()
    for name, value in data.items():
        if NAMES.get(name) not in kinds() or not isinstance(value, bool):
            abort(400, f"{', '.join(NAMES)} must be true or false")
        setattr(me(), SWITCHES[NAMES[name]].key, value)
    g.db.commit()
    return jsonify(_wanted(me()))


@emails_bp.route("/emails/unsubscribe/<token>", methods=["GET", "POST"])
@public
def unsubscribe(token: str):
    """From the link in an email, without signing in. Mail scanners open links by themselves, so only a POST changes something: the button on this page, or the one that the mail app shows."""
    db = g.db
    found = read_unsubscribe(token)
    user = found and db.get(User, found[0])
    if not found or not user:
        text = "You can turn emails off in CMU Cal, under Email in the account menu."
        return _page(404, title="This link doesn't work", text=text)
    about = ABOUT[found[1]]
    if request.method == "GET":
        return _page(200, title=f"Unsubscribe from {about}?", button="Unsubscribe")
    setattr(user, SWITCHES[found[1]].key, False)
    db.commit()
    text = f"You won't get {about} anymore."
    return _page(200, title="You're unsubscribed", text=text)


def _page(status: int, title: str, text: str = "", button: str = "") -> Response:
    # nosemgrep: python.flask.security.xss.audit.direct-use-of-jinja2.direct-use-of-jinja2
    page = TEMPLATES.get_template("unsubscribe.html").render(
        title=title, text=text, button=button
    )
    response = Response(page, status)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
    )
    return response
