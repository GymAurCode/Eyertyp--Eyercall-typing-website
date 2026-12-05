from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    ENVIRONMENT: str = "development"
    APP_NAME: str = "TypeForge"
    APP_HOST: str = "0.0.0.0"
    APP_PORT: int = 8000

    DATABASE_URL: str = "sqlite:///./typing_master.db"

    JWT_SECRET: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    REDIS_URL: str = ""

    CORS_ORIGINS: str = "http://localhost:5173"

    RATE_LIMIT_AUTH_PER_MINUTE: int = 15
    RATE_LIMIT_TEST_START_PER_MINUTE: int = 30
    RATE_LIMIT_TEST_COMPLETE_PER_MINUTE: int = 30

    MAX_HUMAN_WPM: int = 250
    MAX_WORDS_MODE_DURATION_MINUTES: int = 10
    DUPLICATE_RESULT_FINGERPRINT_WINDOW_MINUTES: int = 1440

    SEED_ON_START: bool = False
    ADMIN_USERNAME: str = "admin"
    ADMIN_EMAIL: str = "admin@example.com"
    ADMIN_PASSWORD: str = "change-me-admin-password"

    @property
    def cors_origin_list(self) -> List[str]:
        """Normalize the comma-separated allowlist into exact browser origins.

        Railway variables are easy to paste with a trailing slash or quotes.
        Browsers never send those characters in an Origin header, so normalize
        them here rather than silently rejecting every preflight request.
        """
        origins: List[str] = []
        for raw in self.CORS_ORIGINS.split(","):
            origin = raw.strip().strip('"').strip("'").rstrip("/").lower()
            if origin:
                origins.append(origin)
        return origins

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"

    @property
    def is_test(self) -> bool:
        return self.ENVIRONMENT.lower() == "test"

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()