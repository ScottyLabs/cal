import re

MAX_LENGTH = 200
# "We play games." needs the next sentence to say something.
MIN_LENGTH = 40

# Not after "e.g.", an initial or the number of a list item.
_SENTENCE_END = re.compile(
    r"(?<!\be\.g)(?<!\bi\.e)(?<!\b[A-Z])(?<!\b\d)[.!?][\"\u201d)]?(?=\s+[\"\u201c(]?[A-Z]|$)"
)


def first_sentence(description: str | None) -> str | None:
    """The beginning of a description up to a sentence end, or up to a word when that is too long to read in a list."""
    text = " ".join((description or "").split())
    ends = (match.end() for match in _SENTENCE_END.finditer(text))
    said = text[: next((end for end in ends if end >= MIN_LENGTH), None)]
    if len(said) > MAX_LENGTH:
        said = said[: MAX_LENGTH - 3].rpartition(" ")[0].rstrip(",;:") + "..."
    return said or None
