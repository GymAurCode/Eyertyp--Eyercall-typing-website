"""Google Identity Services ID-token verification."""

from datetime import datetime, timezone

from google.auth.transport.requests import Request
from google.oauth2 import id_token


class GoogleAuthError(ValueError):
    """A Google ID token is invalid or does not assert a usable identity."""


_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


def verify_google_identity(credential: str, audience: str) -> dict[str, str]:
    try:
        claims = id_token.verify_oauth2_token(
            credential, Request(), audience=audience
        )
    except Exception as exc:
        raise GoogleAuthError("Google credential verification failed") from exc

    if not isinstance(claims, dict):
        raise GoogleAuthError("Google credential claims are not acceptable")

    issuer = claims.get("iss")
    subject = claims.get("sub")
    email = claims.get("email")
    verified = claims.get("email_verified")
    expiration = claims.get("exp")
    audiences = claims.get("aud")
    audience_matches = (
        audience in audiences if isinstance(audiences, list) else audiences == audience
    )
    try:
        not_expired = float(expiration) > datetime.now(timezone.utc).timestamp()
    except (TypeError, ValueError):
        not_expired = False

    if (
        not isinstance(issuer, str)
        or issuer not in _ISSUERS
        or not audience_matches
        or not isinstance(subject, str)
        or not subject.strip()
        or not isinstance(email, str)
        or not email.strip()
        or verified is not True
        or not not_expired
    ):
        raise GoogleAuthError("Google credential claims are not acceptable")
    return {"sub": str(subject), "email": email.strip()}
