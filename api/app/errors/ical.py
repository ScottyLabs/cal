class ICalFetchError(Exception):
    """Why a calendar cannot be read, in words for the person who linked it."""

    def __init__(self, message: str):
        self.message = message
        super().__init__(message)
