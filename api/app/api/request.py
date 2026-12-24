"""What every route needs from a request."""

from datetime import date

from flask import abort, jsonify, request
from werkzeug.exceptions import HTTPException

from app.utils.date import parse_day


def body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        abort(400, "Body must be a JSON object")
    return data


def day_arg(name: str) -> date | None:
    """The date in the address, like ?day=2027-01-31."""
    text = request.args.get(name)
    day = parse_day(text)
    if text and not day:
        abort(400, f"{name} must be a date")
    return day


def for_a_while(response, seconds: int):
    """The same for everyone, so it can be kept."""
    response.headers["Cache-Control"] = f"public, max-age={seconds}"
    return response


def say_why(error: HTTPException):
    """Every refusal and failure as {"error": "..."}. Flask logs the reason of a failure, and the answer never has it."""
    message = "Internal server error" if error.code == 500 else error.description
    response = jsonify({"error": message})
    response.status_code = error.code or 500
    return response
