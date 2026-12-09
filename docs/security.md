# Production security configuration

Operator notes for the settings the API validates at startup. Every value below
is read from the environment; nothing here is stored in the repository.

## 1. `JWT_SECRET`

Sessions and refresh tokens are signed with `JWT_SECRET`. There is **no
built-in default**: an empty value in development or test produces a random
per-process secret (sessions stop working after a restart, which is intended),
and production refuses to start.

Generate a secret:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

| Environment | `JWT_SECRET` empty | Placeholder (`change-me-in-production`, `secret`, ...) | Shorter than 32 chars | Fewer than 10 distinct chars / all digits |
| --- | --- | --- | --- | --- |
| development, test | random per process | **startup error** | allowed | allowed |
| production | **startup error** | **startup error** | **startup error** | **startup error** |

A rejected configuration raises `ConfigurationError` at import/startup, so the
process exits before serving a request:

```
app.config.ConfigurationError: Refusing to start: the security configuration is unsafe.
  - JWT_SECRET is not set
Set JWT_SECRET in the deployment environment. Generate one with:
    python -c "import secrets; print(secrets.token_urlsafe(48))"
```

The error names the variable and the rule it breaks; it never includes the
secret, so it is safe to paste into a build log or an incident channel.

`EMAIL_VERIFICATION_TOKEN_SECRET` falls back to `JWT_SECRET` when empty, so a
strong `JWT_SECRET` also protects the verification token HMAC.

> Rotating `JWT_SECRET` signs every user out (all access and refresh tokens
> fail verification) and invalidates outstanding verification links. Rotate
> during a maintenance window, or set a separate `EMAIL_VERIFICATION_TOKEN_SECRET`
> first so verification links survive a signing-key rotation.

## 2. Log redaction

Verification links carry a single-use token in the query string, and the HTTP
access log records request targets. `app/logging_config.py` installs a
`LogRecord` factory that rewrites sensitive query parameters before any handler
formats the record, so every sink (uvicorn access/error logs, application
loggers, Railway stdout capture) shows:

```
127.0.0.1:57371 - "GET /api/auth/verify-email?token=[REDACTED] HTTP/1.1" 200 OK
```

Redacted parameters: `token`, `verification_token`, `access_token`,
`refresh_token`, `id_token`, `password`, `secret`, `api_key`, `apikey`,
`signature`, `code`. Access logs stay enabled; nothing is turned off.

Covered by `tests/test_security_hardening.py`:

- `test_uvicorn_access_log_redacts_a_real_verification_token` (uvicorn's own
  `AccessFormatter`),
- `test_real_uvicorn_access_log_never_prints_the_verification_token` (a real
  uvicorn process; asserts a genuine token never appears in its stdout),
- `test_application_loggers_cannot_emit_a_verification_url`.

## 3. Client IPs behind a proxy

`app.rate_limit.client_key()` decides which address a rate-limit bucket is
keyed on. `X-Forwarded-For` is only read when `TRUSTED_PROXY_HOPS > 0`, and then
only the entry appended by the **last** trusted proxy: everything to its left
was supplied by the caller and is ignored. Unparseable values fall back to the
socket peer.

| Deployment | `TRUSTED_PROXY_HOPS` |
| --- | --- |
| Railway (edge proxy in front of the container) | `-1` (auto: 1 in production) or `1` |
| Behind an additional CDN/WAF that also appends | `2` |
| Container reachable directly (no proxy) | `0` |

Behind Railway the platform overwrites `X-Forwarded-For` with the caller's
address before forwarding, so the right-most entry is the client. A request
sending `X-Forwarded-For: 1.2.3.4` therefore lands in the bucket for the
address Railway appended, never in a bucket of its choosing:
`test_rotating_spoofed_forwarded_for_cannot_evade_the_login_lockout` proves the
login lockout still engages when the caller invents a new address per attempt.

If `TRUSTED_PROXY_HOPS` is set higher than the real number of proxies, clients
can spoof again. If it is set to `0` while a proxy is present, every caller
shares one bucket (limits become global). Match it to the deployment.

## 4. Rate limiter durability

The limiter has two backends:

| Backend | State | Survives restart | Shared across workers |
| --- | --- | --- | --- |
| in-memory (default, no `REDIS_URL`) | a `deque` per key in this process | **no** | no |
| Redis (`REDIS_URL` set) | counter per key with a TTL | yes | yes |

With the default backend every deploy, Railway health-check recycle, or crash
**resets all counters**. That briefly re-opens the login-failure window an
attacker needs for a few password guesses; the per-account lockout starts again
from zero. It also means a run with multiple worker processes enforces each
limit once per worker.

For production scaling set `REDIS_URL` to a managed Redis with persistence
(Railway's Redis plugin, Upstash, Redis Cloud). The limiter picks it up
automatically, keeps the same keys and windows, and falls back to memory if
Redis is unreachable -- the fallback is logged by the `typeforge.rate_limit`
logger so a silent degradation to per-process limits shows up in the log.

Known difference between the backends: the Redis counter refreshes its TTL on
every hit, so a bucket under constant traffic empties only after the traffic
stops for a full window. That direction is stricter than the in-memory window
(never weaker), and the login lockout still clears on a successful login.

## 5. Database migrations

Run migrations as the Railway **release/pre-deploy command**, not at container
startup, and never twice concurrently:

```bash
cd backend && alembic upgrade head
```

`b7c1d2e3f4a5_add_email_verification` only adds a nullable column set
(`users.is_email_verified` default `false`, `users.email_verified_at` nullable)
and a new `email_verification_tokens` table, so existing rows are untouched and
no backfill is needed. `downgrade()` drops the token table and the two columns;
**rolling back discards verification state**: every user becomes unverified and
outstanding links stop working. Existing accounts and passwords are unaffected.
Take a database snapshot before downgrading.

## 6. Administrator credentials

`ADMIN_PASSWORD` has **no built-in default**. `SEED_ON_START` is development
only (the lifespan refuses to seed in production), and the seeder itself calls
`ensure_secure_configuration()` before creating anything, so a direct
`run_seed()` in a script cannot create an account either.

`ADMIN_PASSWORD` is rejected when:

- `SEED_ON_START=true` and it is empty (the admin would be unusable),
- it is shorter than 12 characters,
- it is a published placeholder (`change-me-admin-password`, `password123`, ...),
- it equals `ADMIN_USERNAME` or `ADMIN_EMAIL`.

The length, placeholder and equality rules apply in production even with
seeding off, because a pasted placeholder is one flag away from becoming a
live login. The error message names the variable, never the value.

The development seeder also creates demo users (`nova`, `drifter`, `keycap`,
`pulse`) with a fixed, documented password. They only exist when
`SEED_ON_START=true` in a non-production environment.

## 7. Email delivery failures

Resend transport errors (timeout, DNS, TLS, connection reset) and provider
rejections (HTTP >= 400) are both converted to `EmailDeliveryError`, which the
auth endpoints turn into a 502 (or a swallowed retryable state at
registration). The verification token issued for that attempt is invalidated
at the same time, so an outage never leaves a live link that was never
delivered. Only the HTTP status and the provider request id are logged.


## 8. Turnstile action binding

The widget declares a per-form action (`register`, `login`, `google`,
`send_verification`, `change_email`) and the API checks Siteverify's returned
hostname and action against that widget action. The Google endpoint is shared
by the login and registration pages, so it accepts only the corresponding
server-allow-listed widget actions (`login`, `register`, or `google` for
verification-email resends); it never trusts an action claimed by the browser.
Leave `TURNSTILE_EXPECTED_ACTION` empty: it pins one action globally and cannot
match all forms. Set `TURNSTILE_EXPECTED_HOSTNAME` to the production hostname
for additional hardening.

## 9. Email verification is not an access gate

An unverified account still receives a session: it can type, save results, and
keep personal bests and statistics. Until the address is verified it is left out
of the leaderboard and gets no ranks, prestige or achievements
(`app/services/results.py`). The single-use verification link or a Google ID
token whose signature, audience, issuer, expiration, and verified-email claim
have been checked can set `is_email_verified = true`.

## 10. Google sign-in

Google sign-in is opt-in. Create a Google OAuth 2.0 **Web application** client
and set its client ID as both backend `GOOGLE_CLIENT_ID` and frontend
`VITE_GOOGLE_CLIENT_ID`. Configure the frontend's deployed origin in the
client's authorized JavaScript origins. Keep the two IDs identical; the API
returns a clear 503 and the frontend displays an unavailable state if either
side is not configured. No client secret is needed or accepted by this flow.

The browser obtains a short-lived Google ID token using Google Identity
Services. The API verifies Google's signature and all identity claims before
linking the verified email to an existing account or creating a new one. The
ID token is only sent in the request body and is never stored; the site issues
its regular access and rotating refresh-session tokens after verification.
