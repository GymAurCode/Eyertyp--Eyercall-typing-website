import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import ensure_secure_configuration, get_settings
from app.database import SessionLocal, get_db, init_db
from app.logging_config import install_log_redaction
from app.models import Season
from app.seed import run_seed
from app.services.achievements import ensure_achievement_catalog
from app.services.bots import ensure_bot_opponents, refresh_bot_scores
from app.services.learning_achievements import ensure_learning_achievement_catalog
from app.services.learning_course import ensure_learning_course
from app.services.season import ensure_current_season, get_current_season
from app.services.titles import run_title_maintenance
from app.api import (
    achievements,
    admin,
    admin_learning,
    admin_seasons,
    analytics,
    auth,
    games,
    leaderboards,
    learning,
    prestige,
    release_updates,
    seasons,
    settings as settings_api,
    stats,
    tests,
    users,
    ws,
)

# Installed before any request can be served so no log record -- uvicorn's
# access line included -- can carry a verification token or other credential.
install_log_redaction()

settings = get_settings()
logger = logging.getLogger("typeforge")


class _MalformedHttpRequestNoise(logging.Filter):
    """
    Drop uvicorn's "Invalid HTTP request received." warning from the log.

    This is not an application error and there is nothing in this service to
    fix: it means a client spoke TLS, HTTP/2, or plain garbage at the plain-HTTP
    port -- typically a browser or an extension that upgraded the scheme before
    the request was made, or a scanner walking the port. Uvicorn logs it at
    WARNING for every such handshake, which buries the lines worth reading.

    Dropping the record keeps genuine protocol mistakes observable during
    debugging (the connection is still refused) without letting a probe turn
    the log into background noise.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        return "Invalid HTTP request received" not in record.getMessage()


logging.getLogger("uvicorn.error").addFilter(_MalformedHttpRequestNoise())


def recover_seasons_for_request(db: Session = Depends(get_db)) -> None:
    now = datetime.now(timezone.utc)
    expired = (
        db.query(Season.id)
        .filter(Season.status == "active", Season.end_at <= now)
        .first()
    )
    current = get_current_season(db, now)
    if expired is not None or current is None:
        upcoming = (
            db.query(Season.id)
            .filter(Season.status == "active", Season.start_at > now)
            .first()
        )
        if expired is not None or upcoming is None:
            ensure_current_season(db, now)
            db.commit()


async def _title_maintenance_loop() -> None:
    """Keep snapshots and weekly checks current even when nobody visits.

    Awards are still evaluated on leaderboard/title reads. This loop makes the
    daily boundary and the seven-day verification happen without user traffic.
    """
    while True:
        try:
            await asyncio.to_thread(run_title_maintenance)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Scheduled title maintenance failed")
        await asyncio.sleep(settings.TITLE_MAINTENANCE_INTERVAL_SECONDS)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Last line of defence: refuse to serve traffic with an unsafe secret even if
    # settings were replaced after import. Raises ConfigurationError, which
    # uvicorn reports as "Application startup failed" and exits non-zero on.
    ensure_secure_configuration(settings)
    init_db()
    session = SessionLocal()
    try:
        ensure_achievement_catalog(session)
        ensure_learning_achievement_catalog(session)
        ensure_learning_course(session)
        if settings.ENABLE_BOT_OPPONENTS:
            try:
                ensure_bot_opponents(session)
                # Force the snapshot at startup so a scoring change (for
                # example the widened speed band) reaches an existing board
                # immediately instead of waiting for the refresh window.
                refresh_bot_scores(session, force=True)
            except Exception:
                # A bot snapshot failure must not take the API down. The next
                # leaderboard read retries the deterministic refresh.
                session.rollback()
                logger.exception("Could not prepare AI opponents")
        if settings.SEED_ON_START and settings.is_production is False:
            run_seed()
    finally:
        session.close()

    maintenance_task = None
    if settings.TITLE_MAINTENANCE_ENABLED and not settings.is_test:
        maintenance_task = asyncio.create_task(_title_maintenance_loop())

    logging.getLogger("uvicorn.error").info(
        "Application started (env=%s, cors=%s)",
        settings.ENVIRONMENT,
        settings.cors_origin_list,
    )
    if settings.is_production:
        missing = [
            name
            for name, value in (
                ("TURNSTILE_SECRET_KEY", settings.TURNSTILE_SECRET_KEY),
                ("RESEND_API_KEY", settings.RESEND_API_KEY),
                ("EMAIL_FROM", settings.EMAIL_FROM),
                ("FRONTEND_URL", settings.FRONTEND_URL),
            )
            if not value.strip()
        ]
        if missing:
            logging.getLogger("uvicorn.error").warning(
                "Production is missing security/email configuration: %s",
                ", ".join(missing),
            )
    try:
        yield
    finally:
        if maintenance_task is not None:
            maintenance_task.cancel()
            with suppress(asyncio.CancelledError):
                await maintenance_task


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    lifespan=lifespan,
    dependencies=[Depends(recover_seasons_for_request)],
    docs_url="/api/docs" if not settings.is_production else None,
    redoc_url=None,
    openapi_url="/api/openapi.json" if not settings.is_production else None,
)

# 8 MiB covers avatars and replays with headroom; anything larger is abuse.
_MAX_REQUEST_BYTES = 8 * 1024 * 1024


@app.middleware("http")
async def enforce_https_and_body_limit(request: Request, call_next):
    """Redirect plain HTTP to HTTPS in production and cap request bodies."""
    if settings.is_production:
        forwarded = request.headers.get("x-forwarded-proto", "")
        scheme = forwarded.split(",")[0].strip().lower() or request.url.scheme
        host = request.headers.get("host", "")
        if scheme == "http" and host and "localhost" not in host and not host.startswith("127."):
            from fastapi.responses import RedirectResponse

            return RedirectResponse(str(request.url.replace(scheme="https")), status_code=308)

    try:
        length = int(request.headers.get("content-length", "0") or 0)
    except ValueError:
        length = 0
    if length > _MAX_REQUEST_BYTES:
        return JSONResponse(status_code=413, content={"detail": "Request body too large"})

    # A chunked upload sends no Content-Length, so the declared header above
    # cannot bound it. Count the bytes as they arrive and hand the endpoint a
    # buffered request only when the whole body fits.
    if request.headers.get("transfer-encoding"):
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > _MAX_REQUEST_BYTES:
                return JSONResponse(
                    status_code=413, content={"detail": "Request body too large"}
                )
        buffered = body

        async def receive() -> dict:
            return {"type": "http.request", "body": buffered, "more_body": False}

        request = Request(request.scope, receive)

    return await call_next(request)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
        # This service returns JSON only (docs use the local Swagger bundle), so
        # a strict policy cannot break the API and does block injected markup.
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        )
    return response


@app.middleware("http")
async def handle_unexpected_errors(request: Request, call_next):
    try:
        return await call_next(request)
    except SQLAlchemyError:
        logger.exception("Database error on %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})
    except Exception:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_error_handler(request: Request, exc: SQLAlchemyError):
    logger.exception("Database error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/", include_in_schema=False)
def root():
    """
    The API answers on its own origin.

    Browsers and uptime probes point at the bare host (http://127.0.0.1:8000/)
    before they know about /api; without a route there uvicorn logs a 404 for
    every such visit. A small, honest JSON summary is cheaper than a redirect
    to the SPA, which this service does not serve.
    """
    return {
        "app": settings.APP_NAME,
        "status": "ok",
        "environment": settings.ENVIRONMENT,
        "docs": "/api/docs" if not settings.is_production else None,
    }

@app.get("/api/health")
@app.get("/health", include_in_schema=False)
def health():
    return {"status": "ok", "app": settings.APP_NAME, "environment": settings.ENVIRONMENT}


app.include_router(auth.router)
app.include_router(users.router)
app.include_router(tests.router)
app.include_router(leaderboards.router)
app.include_router(stats.router)
app.include_router(analytics.router)
app.include_router(achievements.router)
app.include_router(prestige.router)
app.include_router(seasons.router)
app.include_router(settings_api.router)
app.include_router(admin.router)
app.include_router(admin_learning.router)
app.include_router(admin_seasons.router)
app.include_router(release_updates.public_router)
app.include_router(release_updates.admin_router)
app.include_router(learning.router)
# NOTE: multiplayer is no longer mounted here.
#
# It used to be `app.include_router(multiplayer.router)`, serving JWT-authed
# rooms over /ws/multiplayer. Multiplayer now runs on the Node + Socket.IO
# server in /server, which identifies players by nickname rather than a token.
# The old endpoints and their state are unused and safe to delete; see
# /server/STORAGE.md.
app.include_router(games.router)
app.include_router(ws.router)