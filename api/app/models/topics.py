"""What an event is about, as its source says."""

from collections.abc import Iterable

from app.models.models import Organization

# The university says it by who holds it.
HOSTS = {
    "Athletics": ["Sports"],
    "School of Art": ["Art"],
    "School of Drama": ["Performance"],
    "School of Music": ["Music"],
}
# What the tags of a club, the topics of an event and the department of a course have in common. Left out is what says little, such as "Social".
INTERESTS = {
    "Games": {"Gaming"},
    "Dance": {"Dance", "Dance-focused"},
    "Music": {"Music", "Music-focused", "57"},
    "Theater": {"Performance", "Performance/Artistic", "54"},
    "Art": {"Art", "Maker Activities", "60"},
    "Sports": {
        "Sports",
        "Sports and Recreation",
        "Club Sports/Recreation",
        "Martial Arts",
    },
    "Technology": {"Technology", "Engineering", "Hackathon"},
    "Sustainability": {"Sustainability"},
    "Community service": {"Community Engagement", "Civic Engagement", "Philanthropy"},
    "Careers": {"Career Recruiting", "Networking", "Professional"},
}


def topics_of(description: str | None, source_url: str | None, host: str) -> list[str]:
    """TartanConnect's are the last line of what its importer writes, see describe()."""
    if source_url and "tartanconnect" in source_url and description:
        last = description.split("\n")[-1]
        return [] if last.endswith(".") else last.split(", ")
    return HOSTS.get(host, [])


def interests(host: Organization, topics: Iterable[str] = ()) -> list[str]:
    """What a host is about. A club says it better than its events, which have all kinds of topics. `topics`: from topics_of, for others."""
    if host.type == "COURSE":
        words = {host.name[:2]}
    elif host.type == "CLUB":
        words = set(host.tags or [])
    else:
        words = {*topics, *HOSTS.get(host.name, [])}
    return [name for name, of in INTERESTS.items() if not of.isdisjoint(words)]


def is_for_everyone(description: str | None) -> bool:
    """TartanConnect says of an event whether one has to be a member, see describe()."""
    first = (description or "").split("\n")[0]
    return "No membership required." in first or first == "Open to everyone."
