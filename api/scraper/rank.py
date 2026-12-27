"""Which source an event is taken from when several list it."""

from sqlalchemy import or_

from app.models.models import Event
from app.services.save_events import Rank

UNIVERSITY = "https://events.cmu.edu/"
TARTANCONNECT = "https://tartanconnect.cmu.edu/"
LIBRARIES = "https://cmu.libcal.com/"
ART = "https://art.cmu.edu/"
# It repeats what others hold.
COMPUTER_SCIENCE = "https://www.cs.cmu.edu/calendar/"

# What the links of their events begin with, the best one first.
SITES = (UNIVERSITY, TARTANCONNECT, LIBRARIES, ART, COMPUTER_SCIENCE)


def rank(site: str) -> Rank:
    i = SITES.index(site)
    better, worse = (
        or_(False, *(Event.source_url.startswith(other) for other in others))
        for others in (SITES[:i], SITES[i + 1 :])
    )
    return Rank(site, better, worse)
