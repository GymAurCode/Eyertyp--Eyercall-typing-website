import logging
import secrets
from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

logger = logging.getLogger("typeforge.config")

# Minimum length for a production signing secret. 32 bytes of entropy is what
# HS256 needs to be out of brute-force reach for a leaked-token attack.
MIN_PRODUCTION_JWT_SECRET_LENGTH = 32

# A secret made of a handful of repeated characters has almost no entropy even
# when it is long enough, so length alone is not a sufficient check.
_MIN_DISTINCT_SECRET_CHARACTERS = 10

# Values that appear in examples, tutorials and older versions of this project.
# They are public knowledge, so they are never acceptable as a signing key.
_KNOWN_WEAK_SECRETS = frozenset(
    {
        "change-me-in-production",
        "change-me-admin-password",
        "change-me",
        "changeme",
        "changethis",
        "change-this",
        "secret",
        "secret-key",
        "secretkey",
        "jwt-secret",
        "jwt_secret",
        "jwtsecret",
        "my-secret",
        "mysecret",
        "your-secret-key",
        "your_secret_key",
        "supersecret",
        "super-secret",
        "password",
        "password123",
        "test",
        "test-secret",
        "dev",
        "development",
        "example",
        "eyertype",
        "typeforge",
    }
)


# The seeded admin account is a real credentialed login, so its password is
# held to the same bar as the signing secret. 12 characters is the shortest
# length that still gives bcrypt something to work with under an online guess.
MIN_ADMIN_PASSWORD_LENGTH = 12


class ConfigurationError(RuntimeError):
    """An unsafe or incomplete production configuration.

    The message names the offending variables and what is wrong with them. It
    never contains the value itself, so the error is safe to print to a build
    log or an incident channel.
    """


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    ENVIRONMENT: str = "development"
    APP_NAME: str = "TypeForge"
    APP_HOST: str = "0.0.0.0"
    APP_PORT: int = 8000

    DATABASE_URL: str = "sqlite:///./typing_master.db"

    # No built-in fallback: a default signing key is a shipping credential. When
    # this is empty outside production, get_settings() generates an ephemeral
    # per-process secret instead, so a weak static value can never be used.
    JWT_SECRET: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    REDIS_URL: str = ""

    # How many reverse proxies sit in front of this service and append the real
    # client address to X-Forwarded-For. -1 means "auto": one hop in production
    # (Railway's edge proxy), none elsewhere. See trusted_proxy_hops.
    TRUSTED_PROXY_HOPS: int = Field(default=-1, ge=-1, le=16)

    CORS_ORIGINS: str = ""

    RATE_LIMIT_AUTH_PER_MINUTE: int = 15
    RATE_LIMIT_TEST_START_PER_MINUTE: int = 30
    RATE_LIMIT_TEST_COMPLETE_PER_MINUTE: int = 30
    # Failed logins per client+account before the pair is temporarily blocked.
    RATE_LIMIT_LOGIN_FAILURES: int = 5
    RATE_LIMIT_LOGIN_FAILURE_WINDOW_SECONDS: int = 900

    # --- Email verification ---
    # Frontend origin used to build the verification link.
    FRONTEND_URL: str = "http://localhost:5173"
    # Resend transactional email. Values are never returned to clients.
    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = "EyerType <verify@eyertype.com>"
    # HMAC key for stored verification-token hashes. Falls back to JWT_SECRET.
    EMAIL_VERIFICATION_TOKEN_SECRET: str = ""
    EMAIL_VERIFICATION_TTL_HOURS: int = 24
    EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: int = 60
    RATE_LIMIT_VERIFICATION_RESEND_PER_HOUR: int = 5
    RATE_LIMIT_VERIFICATION_ATTEMPTS_PER_MINUTE: int = 20
    EMAIL_VERIFICATION_BASE_PATH: str = "/verify-email"

    # Google Identity Services OAuth ID-token audience. Empty disables Google
    # sign-in; credentials are still verified against Google's signing keys.
    GOOGLE_CLIENT_ID: str = ""

    # --- Password reset ---
    PASSWORD_RESET_TTL_MINUTES: int = 60
    PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: int = 60
    RATE_LIMIT_PASSWORD_RESET_EMAILS_PER_HOUR: int = 3
    RATE_LIMIT_PASSWORD_RESET_ATTEMPTS_PER_MINUTE: int = 20

    # --- Cloudflare Turnstile ---
    TURNSTILE_SECRET_KEY: str = ""
    TURNSTILE_SITEVERIFY_URL: str = (
        "https://challenges.cloudflare.com/turnstile/v0/siteverify"
    )
    # Optional hardening: pin the widget hostname/action. Empty means "only
    # enforce when the browser sends them" (Cloudflare omits them for some
    # widget modes, so an empty check stays compatible).
    TURNSTILE_EXPECTED_HOSTNAME: str = ""
    TURNSTILE_EXPECTED_ACTION: str = ""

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
    # No built-in default: the seeded administrator is a real login. Enabling
    # SEED_ON_START without a strong ADMIN_PASSWORD refuses to start, and a
    # weak value in production is rejected even when seeding is off.
    ADMIN_PASSWORD: str = ""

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
    def email_verification_secret(self) -> str:
        """Key used to HMAC verification tokens. Never logged or returned."""
        return self.EMAIL_VERIFICATION_TOKEN_SECRET or self.JWT_SECRET

    @property
    def email_delivery_configured(self) -> bool:
        return bool(self.RESEND_API_KEY.strip() and self.EMAIL_FROM.strip())

    @property
    def turnstile_required(self) -> bool:
        """Turnstile is mandatory in production, and whenever a secret exists.

        Failing closed in production is deliberate: a deployment missing the
        secret must not silently drop bot protection on the public login and
        signup endpoints.
        """
        return bool(self.TURNSTILE_SECRET_KEY.strip()) or self.is_production

    @property
    def trusted_proxy_hops(self) -> int:
        """Number of proxies in front of the service whose headers we trust.

        Client IPs are only read from X-Forwarded-For when this is greater than
        zero, and then only the entry that the *last* trusted proxy appended is
        used. Anything further left in the header was supplied by the caller and
        can be spoofed, so it is ignored.
        """
        if self.TRUSTED_PROXY_HOPS >= 0:
            return self.TRUSTED_PROXY_HOPS
        return 1 if self.is_production else 0

    @property
    def jwt_secret_problem(self) -> str | None:
        """Why the configured signing secret is unusable, or None if it is fine."""
        problems = _jwt_secret_problems(self)
        return problems[0] if problems else None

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


def _jwt_secret_problems(settings: "Settings") -> List[str]:
    """Describe why JWT_SECRET is unsafe to sign tokens with.

    Every message names the variable and the rule it breaks; none of them
    include the secret itself.
    """
    secret = settings.JWT_SECRET.strip()
    if not secret:
        return ["JWT_SECRET is not set"]
    if secret.lower() in _KNOWN_WEAK_SECRETS:
        return ["JWT_SECRET is a published placeholder value, not a secret"]

    if not settings.is_production:
        return []

    problems: List[str] = []
    if len(secret) < MIN_PRODUCTION_JWT_SECRET_LENGTH:
        problems.append(
            f"JWT_SECRET must be at least {MIN_PRODUCTION_JWT_SECRET_LENGTH} "
            "characters in production (it is shorter)"
        )
    if len(set(secret)) < _MIN_DISTINCT_SECRET_CHARACTERS:
        problems.append(
            "JWT_SECRET repeats too few distinct characters to be a strong secret"
        )
    if secret.isdigit():
        problems.append("JWT_SECRET must not be a plain number")
    return problems


def _admin_password_problems(settings: "Settings") -> List[str]:
    """Why ADMIN_PASSWORD is unsafe for the seeded administrator account.

    Checked even when seeding is off: a placeholder pasted into the production
    environment is one SEED_ON_START toggle away from becoming a login.
    """
    password = settings.ADMIN_PASSWORD
    stripped = password.strip()
    if not stripped:
        if settings.SEED_ON_START:
            return [
                "SEED_ON_START is enabled but ADMIN_PASSWORD is not set; the "
                "seed would create an administrator nobody can log in as"
            ]
        return []

    problems: List[str] = []
    if stripped.lower() in _KNOWN_WEAK_SECRETS:
        problems.append("ADMIN_PASSWORD is a published placeholder value")
    if len(stripped) < MIN_ADMIN_PASSWORD_LENGTH:
        problems.append(
            f"ADMIN_PASSWORD must be at least {MIN_ADMIN_PASSWORD_LENGTH} characters"
        )
    if stripped.lower() in {
        settings.ADMIN_USERNAME.strip().lower(),
        settings.ADMIN_EMAIL.strip().lower(),
    }:
        problems.append("ADMIN_PASSWORD must not equal ADMIN_USERNAME or ADMIN_EMAIL")

    if not problems:
        return []
    # Outside production an unseeded placeholder is harmless; once seeding is
    # on, the account it creates would carry it.
    if settings.SEED_ON_START or settings.is_production:
        return problems
    return []


def configuration_problems(settings: "Settings") -> List[str]:
    """All blocking configuration problems, as operator-facing sentences."""
    return _jwt_secret_problems(settings) + _admin_password_problems(settings)


def ensure_secure_configuration(settings: "Settings") -> None:
    """Raise :class:`ConfigurationError` instead of starting unsafely.

    Called from :func:`get_settings` (so the process fails at import) and again
    from the application lifespan (so a swapped settings object still cannot
    start the server). The message lists what to fix and never prints values.
    """
    problems = configuration_problems(settings)
    if not problems:
        return
    lines = ["Refusing to start: the security configuration is unsafe."]
    lines.extend(f"  - {problem}" for problem in problems)
    lines.append("Fix the variables above and restart. Generate a JWT_SECRET with:")
    lines.append("    python -c \"import secrets; print(secrets.token_urlsafe(48))\"")
    raise ConfigurationError("\n".join(lines))


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.JWT_SECRET.strip() and not settings.is_production:
        # Local development and tests stay zero-config, but never fall back to a
        # shared static key: a fresh random secret is generated per process.
        settings.JWT_SECRET = secrets.token_urlsafe(48)
        logger.warning(
            "JWT_SECRET is not set; using an ephemeral development secret. "
            "Sessions and verification links issued before a restart stop working."
        )
    ensure_secure_configuration(settings)
    return settings