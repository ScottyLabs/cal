"""What an event is about, as its source says."""

# The university says it by who holds it.
HOSTS = {
    "Athletics": ["Sports"],
    "School of Art": ["Art"],
    "School of Drama": ["Performance"],
    "School of Music": ["Music"],
}


def topics_of(description: str | None, source_url: str | None, host: str) -> list[str]:
    """TartanConnect's are the last line of what its importer writes, see describe()."""
    if source_url and "tartanconnect" in source_url and description:
        last = description.split("\n")[-1]
        return [] if last.endswith(".") else last.split(", ")
    return HOSTS.get(host, [])


def is_for_everyone(description: str | None) -> bool:
    """TartanConnect says of an event whether one has to be a member, see describe()."""
    first = (description or "").split("\n")[0]
    return "No membership required." in first or first == "Open to everyone."
