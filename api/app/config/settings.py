import os


class BaseConfig:
    SECRET_KEY = os.getenv("SECRET_KEY", "supersecretkey")

    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "your-google-client-id")
    GOOGLE_CLIENT_SECRET = os.getenv(
        "GOOGLE_CLIENT_SECRET", "your-google-client-secret"
    )

    GOOGLE_REDIRECT_URI = os.getenv("GOOGLE_REDIRECT_URI")
    FRONTEND_REDIRECT_URI = os.getenv("FRONTEND_REDIRECT_URI")

    SESSION_COOKIE_SAMESITE = "Lax"
    # A slow unrelated response must not put back credentials that were just removed.
    SESSION_REFRESH_EACH_REQUEST = False

    TESTING = False
    DEBUG = False


class DevelopmentConfig(BaseConfig):
    DEBUG = True


class TestingConfig(BaseConfig):
    TESTING = True


class ProductionConfig(BaseConfig):
    SESSION_COOKIE_SECURE = True
