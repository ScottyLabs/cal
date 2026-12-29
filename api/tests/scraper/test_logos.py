"""Copies of the logos on TartanConnect."""

from contextlib import nullcontext
from datetime import date

import pytest
import requests

from app.models.models import AgentRun, Logo, Organization
from scraper import logos, web

UPLOAD = "https://tartanconnect.cmu.edu/upload/tepper"
PNG = b"\x89PNG\r\n and more"


@pytest.fixture
def site(monkeypatch, db):
    """What is at each address there: a file, or the status of a refusal."""
    files, asked = {}, []

    def once(url):
        asked.append(url.removeprefix(f"{UPLOAD}/"))
        found = files.get(asked[-1], 404)
        answer = requests.Response()
        answer.status_code = found if isinstance(found, int) else 200
        answer._content = b"" if isinstance(found, int) else found
        answer.raise_for_status()
        return answer

    monkeypatch.setattr(web, "once", once)
    monkeypatch.setattr(logos, "get_session", lambda: nullcontext(db))
    return files, asked


@pytest.fixture
def copy(db, monkeypatch):
    """One run. Returns what each club has then."""
    monkeypatch.setenv("GOOGLE_REDIRECT_URI", "https://api.test/api/google")

    def run():
        for found in logos.read(date.today()):
            logos.save(db, AgentRun(agent_version="logos"), found)
        db.commit()
        return [url for (url,) in db.query(Organization.logo_url).order_by("id")]

    return run


@pytest.fixture
def club(org_factory):
    def make(logo):
        org = org_factory(name=logo, type="CLUB")
        org.logo_url = logo
        return org

    return make


def test_each_logo_is_copied_once(site, copy, db, club):
    files, asked = site
    names = ("s2_a.png", "b.gif", "s2_c.svg", "s2_gone.png")
    clubs = [club(f"{UPLOAD}/{name}") for name in names]
    ours = club("https://api.test/api/logos/9/x")
    db.commit()
    large = PNG + b"0" * logos.MOST_BYTES
    files |= {"s3_a.png": large, "s2_a.png": PNG, "b.gif": b"GIF89a"}
    files |= {"s3_c.svg": b"<svg onload=''>", "s2_c.svg": b"<svg>"}

    first = copy()
    assert first[0].startswith(f"https://api.test/api/logos/{clubs[0].id}/copy-")
    assert (first[0][-4:], first[1][-4:]) == (".png", ".gif")
    # What cannot be shown safely, or is not there, stays where it is.
    assert first[2:] == [f"{UPLOAD}/s2_c.svg", f"{UPLOAD}/s2_gone.png", ours.logo_url]
    assert db.get(Logo, clubs[0].id).jpeg == PNG

    asked.clear()
    assert copy() == first
    assert not {"s3_a.png", "s2_a.png", "b.gif"} & {*asked}


@pytest.mark.parametrize("status", [401, 403, 429, 500])
def test_nobody_asks_again_after_a_refusal(site, copy, db, club, status):
    files, asked = site
    for name in "ab":
        club(f"{UPLOAD}/{name}")
    db.commit()
    files |= {"a": status, "b": PNG}
    assert copy() == [f"{UPLOAD}/a", f"{UPLOAD}/b"]
    assert asked == ["a"]


def test_an_upload_wins_over_a_copy(db, club):
    org = club("https://api.test/api/logos/1/x")
    late = logos.Copy(org.id, f"{UPLOAD}/a", PNG)
    logos.save(db, AgentRun(agent_version="logos"), late)
    assert org.logo_url.endswith("/x") and not db.get(Logo, org.id)
