import re


def without_secrets(path: str) -> str:
    """An address for a log. Whoever has the link to a schedule, to a plan or to unsubscribe needs nothing else to use it."""
    return re.sub(r"/(feeds|plans|unsubscribe)/[^/?]+", r"/\1/***", path)
