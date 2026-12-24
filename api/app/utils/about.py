import re

MAX_LENGTH = 200
# "We play games." needs the next sentence to say something.
MIN_LENGTH = 40

# Not after "e.g.", an initial or the number of a list item.
_SENTENCE_END = re.compile(
    r"(?<!\be\.g)(?<!\bi\.e)(?<!\b[A-Z])(?<!\b\d)[.!?][\"\u201d)]?(?=\s+[\"\u201c(]?[A-Z]|$)"
)


def first_sentence(description: str | None) -> str | None:
    """The beginning of a description up to a sentence end, or None if that is too long to read in a list."""
    text = " ".join((description or "").split())
    for match in _SENTENCE_END.finditer(text):
        if match.end() >= MIN_LENGTH:
            return text[: match.end()] if match.end() <= MAX_LENGTH else None
    return text if 0 < len(text) <= MAX_LENGTH else None
