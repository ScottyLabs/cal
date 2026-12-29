class ICalFetchError(Exception):
    """Why a calendar cannot be read, in words for the person who linked it."""

    def __init__(self, message: str):
        self.message = message
        super().__init__(message)


class Doubtful(ICalFetchError):
    """There is much less than the last time. `page` is what to keep for the next reading, which decides."""

    def __init__(self, what: str, page: dict):
        self.page = page
        super().__init__(
            f"Most of the {what} are gone. We'll check again in a few hours."
        )
