# Email verification, Turnstile and API hardening

This document covers what was added to EyerType, the environment variables it
needs, the manual steps in Cloudflare / Resend / Railway / Vercel, and how to
roll it out without touching existing accounts.

Nothing here has been deployed from the repository: every "verify" step below is
a manual action in a dashboard.

## 1. What the change does

| Area | Behaviour |
| --- | --- |
| New accounts | Created unverified, immediately mailed a single-use 24 h link. The UI lands on **Check your inbox**. |
| Existing accounts | Untouched: same id, password hash, profile, history, achievements. `is_email_verified` starts `false` and is granted only by a working link (or a manual SQL update, see §7). |
| Sessions | Existing JWT format is unchanged. Unverified users can access only account self-service routes; protected application APIs check the user's current database verification state. A successful verification link issues an EyerType session. |
| Verified account | Everything behaves exactly as before. |
| Unverified account | Can view account details and complete/resend verification only. Protected application APIs, refresh-token exchange, and multiplayer WebSocket access are blocked server-side. |
| Tokens | 32-byte random, HMAC-SHA256 digest stored, plaintext only in the email. Single use, 24 h TTL, previous links invalidated on resend, 60 s resend cooldown and 5 sends per hour per account. |
| Turnstile | Required on register, login, Google sign-in, password reset, resend and change-email. Verified through Cloudflare Siteverify with hostname, action and freshness (`<=300 s` token age) checks. |
| Hardening | HTTPS enforcement in production, strict CORS allowlist, login brute-force lockout, security headers, 8 MiB body cap, generic verification errors (no email enumeration). |

### Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/send-verification` | Bearer | Send/refresh the link for the signed-in account. `429` during cooldown or over the hourly limit. |
| `GET` | `/api/auth/verify-email?token=...` | none | Consume the link. `200` on success, `400` for invalid/expired/used tokens (one generic message). |
| `GET` | `/api/auth/email-verification-status` | Bearer | `is_email_verified`, `email_verified_at` and `resend_available_seconds`. |
| `POST` | `/api/auth/change-email` | Bearer + password | Change the address, reset verification, mail the new one. |
| `POST` | `/api/auth/google` | Google ID token + Turnstile | Verified Google accounts receive a session; unverified accounts receive a verification email and no session. |

`POST /api/auth/register` and `POST /api/auth/login` now accept an optional
`turnstile_token` field and return `user.is_email_verified` /
`user.email_verified_at`.

## 2. Environment variables

### Backend (Railway)

```
JWT_SECRET=<32+ random bytes>                     # required; API refuses to start without it
TRUSTED_PROXY_HOPS=1                              # Railway edge proxy; see docs/security.md
FRONTEND_URL=https://your-app.vercel.app          # origin used in the email link
RESEND_API_KEY=re_...                             # Resend API key
EMAIL_FROM="EyerType <verify@mail.yourdomain.com>"  # address on a Resend-verified domain
EMAIL_VERIFICATION_TOKEN_SECRET=<32+ random bytes>  # optional, defaults to JWT_SECRET
TURNSTILE_SECRET_KEY=0x4AAA...                    # Turnstile secret key
TURNSTILE_EXPECTED_HOSTNAME=your-app.vercel.app   # optional hardening
EMAIL_VERIFICATION_TTL_HOURS=24
EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS=60
RATE_LIMIT_VERIFICATION_RESEND_PER_HOUR=5
RATE_LIMIT_LOGIN_FAILURES=5
RATE_LIMIT_LOGIN_FAILURE_WINDOW_SECONDS=900
CORS_ORIGINS=https://your-app.vercel.app
```

Generate the secret with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
`JWT_SECRET` is validated at startup (length, placeholder rejection) and
verification links are redacted from the access log; both are described in
[docs/security.md](security.md).

If `TURNSTILE_SECRET_KEY` is empty while `ENVIRONMENT=production`, the protected
endpoints answer `503` instead of silently skipping the check (fail closed).
Keeping it empty in development disables the requirement.

`EMAIL_FROM` may be left empty to fall back to
`EyerType <onboarding@resend.dev>`; Resend only delivers that sender to the
Resend account owner, so it is for testing, not for users.

### Frontend (Vercel)

```
VITE_API_URL=https://your-backend.up.railway.app
VITE_TURNSTILE_SITE_KEY=0x4AAA...                 # public site key
```

Leaving `VITE_TURNSTILE_SITE_KEY` empty is fine locally. Production builds
display a configuration error and block authentication submissions without
the public key; the backend independently rejects requests without a valid
Siteverify result.

Google sign-in uses the same Turnstile widget as the login or registration
page and requests a fresh token before posting its Google ID token. Configure
the public site key in Vercel and the matching `TURNSTILE_SECRET_KEY` in the
backend environment. Keep `TURNSTILE_EXPECTED_ACTION` empty; the API verifies
the individual widget action returned by Siteverify.

## 3. Database migration

```bash
cd backend
alembic upgrade head    # c9d0e1f2a3b4 -> b7c1d2e3f4a5
```

The revision only adds columns and one table, and is written with existence
checks so it can be re-run safely. It never rewrites or removes a row:

* `users.is_email_verified` — `boolean NOT NULL DEFAULT false`
* `users.email_verified_at` — `timestamptz NULL`
* `email_verification_tokens` — `id`, `user_id`, `email`, `token_hash` (unique),
  `expires_at`, `used_at`, `request_ip`, `created_at`, `updated_at`

Railway runs the release command before boot; make sure it includes
`alembic upgrade head` (`backend/Procfile` / start command) so the API never
serves a database without the new columns.

The current additive follow-up migration is `f1a2b3c4d5e`, after
`f0a1b2c3d4e5`. It adds nullable `users.display_name` (`VARCHAR(50)`) without
changing usernames, email addresses, Google subjects, leaderboard rows, or
typing history. Google verification requires the preceding
`f0a1b2c3d4e5` migration for the nullable unique `users.google_subject` field.
Neither migration has been applied to production by this repository change.

For Google sign-in, set the same public Web OAuth client ID in backend
`GOOGLE_CLIENT_ID` and frontend `VITE_GOOGLE_CLIENT_ID`. No Google client secret
is used by this ID-token flow. New and existing unverified accounts receive an
EyerType verification email; Google identity verification alone does not grant
an application session.

## 4. Resend setup

1. Create an account at <https://resend.com> and add the domain you will send
   from (e.g. `mail.yourdomain.com`).
2. Resend shows the DNS records to add — SPF (`TXT`), DKIM (`TXT`) and usually
   `MX` for the sending subdomain. Add them at your DNS provider. Nothing is
   changed automatically by this repository.
3. Wait for Resend to report the domain as **Verified**. Delivery to arbitrary
   recipients fails until then.
4. Create an API key with *Sending access* and put it in `RESEND_API_KEY`.
5. Set `EMAIL_FROM` to an address on that verified domain.

Before sending to real users, send one message from the Resend dashboard and
confirm it arrives (check spam too). The backend logs the provider status only —
never the token or the URL.

If Resend fails, registration still succeeds (the account is created unverified)
and the user can resend from the prompt; the failure is logged server-side.

## 5. Cloudflare (Free plan)

### 5.1 Proxy the domain

1. Add the site to Cloudflare and change the registrar’s nameservers to the two
   Cloudflare ones (this is the only DNS change; do it deliberately).
2. Keep the records proxied (orange cloud) for the apex/www if Vercel asks for a
   custom domain, and add the Resend records **unproxied** (grey cloud) — they
   are TXT/MX and must resolve directly.
3. SSL/TLS → Overview → **Full (strict)**.
4. SSL/TLS → Edge Certificates → **Always Use HTTPS** on, **Minimum TLS 1.2**,
   **HSTS** on (6 months, preload optional).

### 5.2 Turnstile

1. Cloudflare dashboard → Turnstile → **Add site** → domain `yourdomain.com` →
   widget mode *Managed*.
2. Copy the **site key** to Vercel (`VITE_TURNSTILE_SITE_KEY`) and the **secret
   key** to Railway (`TURNSTILE_SECRET_KEY`).
3. The widget actions are `register`, `login`, `send_verification`,
   `change_email`. Siteverify checks the hostname and token age. Leave
   `TURNSTILE_EXPECTED_ACTION` empty unless the site uses exactly one action
   (see docs/security.md section 8).

### 5.3 WAF and rate limiting (optional but cheap)

* Security → WAF → custom rules: challenge `/api/auth/*` when the threat score
  is high, or block requests with an empty/odd `User-Agent`.
* Security → Bots: *Bot Fight Mode* on.
* Caching → Cache Rules: bypass cache for `/api/*`.

### 5.4 Origin bypass mitigation

The API host (`*.up.railway.app`) is reachable directly unless you close that
door. With the Cloudflare Free plan:

1. Put the API on a **subdomain behind Cloudflare** (e.g. `api.yourdomain.com`
   → Railway custom domain, proxied) and use that as `VITE_API_URL`, so normal
   traffic arrives through Cloudflare.
2. Railway → Settings → Networking: keep only the custom domain, and remove or
   rotate the public `*.up.railway.app` domain if you do not need it.
3. Turnstile and brute-force lockout still work if someone hits the origin
   directly, because both are enforced inside the API, not at the edge. That is
   the important part: the security decision is never delegated to Cloudflare.
4. Cloudflare is on the free plan, so *Authenticated Origin Pulls* / *mTLS*
   (which would prove at the API that a request came through Cloudflare) are not
   available. If that matters later, upgrade, or filter the Railway service to
   Cloudflare IP ranges at the platform level.

## 6. Deployment order

1. `alembic upgrade head` against the production database (or let the release
   command do it). It is additive, so the running API keeps working.
2. Add the new backend variables in Railway, then redeploy the API.
3. Add `VITE_TURNSTILE_SITE_KEY` in Vercel, then redeploy the frontend.
4. Register a throwaway account, confirm the email arrives, click the link, and
   confirm the leaderboard accepts a run afterwards.
5. Watch the API logs for `email verification` warnings in the first hour.

## 7. Rolling out to existing accounts

Existing accounts stay unverified until a link is used, so the safest rollout is:

1. Deploy and let users verify from the prompt on their next visit.
2. Communications (banner, email) explaining why the prompt appears.
3. If you have other proof of address ownership (e.g. an earlier password-reset
   email that was actually answered) you may backfill deliberately:

```sql
UPDATE users
   SET is_email_verified = true, email_verified_at = now()
 WHERE email_verified_at IS NULL AND id IN ('...');
```

Nothing in the code base backfills automatically, and this document does not
recommend guessing which accounts are legitimate.

## 8. Verifying the deployment

```bash
curl -s https://api.yourdomain.com/api/auth/email-verification-status \
  -H "Authorization: Bearer $TOKEN"
```

* `is_email_verified: false` + a working email → end-to-end delivery works.
* A second request inside 60 s → `429`, no duplicate email.
* Reusing the link → `400 {"detail":"This verification link is invalid or has expired."}`.
* `curl -sI https://api.yourdomain.com/` → `strict-transport-security`,
  `x-content-type-options: nosniff`, `referrer-policy`, `permissions-policy`.

## 9. Tests

```bash
cd backend && pytest tests/test_email_verification.py -q
cd frontend && npx vitest run src/components/__tests__/VerifyEmailGate.test.tsx
```

`backend/tests/test_email_verification.py` covers registration mail, resend
cooldown, the unverified login path, verified login, token consumption, expiry,
replay, invalid tokens, the hourly resend limit, email change, Turnstile accept /
reject / fail-closed and leaderboard gating. `VerifyEmailGate.test.tsx` and the
lobby tests cover the UI half. Resend is never called from tests: messages are
captured in-memory.
