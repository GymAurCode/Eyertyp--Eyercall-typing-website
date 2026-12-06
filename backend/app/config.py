from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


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

    CORS_ORIGINS: str = ""

    RATE_LIMIT_AUTH_PER_MINUTE: int = 15
    RATE_LIMIT_TEST_START_PER_MINUTE: int = 30
    RATE_LIMIT_TEST_COMPLETE_PER_MINUTE: int = 30

    MAX_HUMAN_WPM: int = 250
    MAX_WORDS_MODE_DURATION_MINUTES: int = 10
    DUPLICATE_RESULT_FINGERPRINT_WINDOW_MINUTES: int = 1440

    # AI opponents are product data, not demo seed data. They are enabled in
    # production but never create user accounts or authentication records.
    ENABLE_BOT_OPPONENTS: bool = True
    BOT_REFRESH_HOURS: int = Field(default=6, ge=1, le=168)

    # Daily snapshots, weekly title verification, and season-end awards are
    # maintained by an in-process loop. The work is idempotent, so multiple
    # workers can run it; database constraints keep awards unique.
    TITLE_MAINTENANCE_ENABLED: bool = True
    TITLE_MAINTENANCE_INTERVAL_SECONDS: int = Field(default=1800, ge=60, le=86400)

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

        Production also keeps this deployment's two canonical origins as a
        safety net. The environment variable remains the source of truth and
        can add more origins, but a missing/mistyped Railway variable must not
        take the public site down.
        """
        origins: List[str] = []
        for raw in self.CORS_ORIGINS.split(","):
            origin = raw.strip().strip('"').strip("'").rstrip("/").lower()
            if origin and origin not in origins:
                origins.append(origin)

        if not origins and not self.is_production:
            origins.append("http://localhost:5173")

        if self.is_production:
            canonical = ["https://www.eyertype.com", "https://eyertype.com"]
            extra = [origin for origin in origins if origin not in canonical]
            return canonical + extra

        return origins

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() == "production"

    @property
    def is_test(self) -> bool:
        return self.ENVIRONMENT.strip().lower() == "test"

    @property
    def is_staging(self) -> bool:
        return self.ENVIRONMENT.strip().lower() == "staging"

    @property
    def allows_synthetic_qa(self) -> bool:
        """Synthetic typing attempts are never allowed in production."""
        return self.ENVIRONMENT.strip().lower() in {"staging", "test"}

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")

    @property
    def sqlalchemy_database_url(self) -> str:
        """Use the installed psycopg v3 driver for all PostgreSQL URL forms."""
        url = make_url(self.DATABASE_URL)
        if url.drivername in {"postgres", "postgresql"}:
            url = url.set(drivername="postgresql+psycopg")
        return url.render_as_string(hide_password=False)


@lru_cache
def get_settings() -> Settings:
    return Settings()