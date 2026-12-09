"""Transactional email delivery through Resend.

Only this module talks to the provider. Tokens are never logged: delivery
failures log the recipient's domain and the provider error code, not the link.
"""

from __future__ import annotations

import html
import logging
from dataclasses import dataclass, field
from typing import Any

import httpx

from app.config import get_settings

logger = logging.getLogger("typeforge.email")
settings = get_settings()

RESEND_ENDPOINT = "https://api.resend.com/emails"

# Local/dev/test capture. Tests read this instead of sending real mail.
OUTBOX: list[dict[str, Any]] = []


class EmailNotConfigured(RuntimeError):
    """Raised in production when Resend credentials are missing."""


class EmailDeliveryError(RuntimeError):
    """Raised when the provider rejects or cannot accept the message."""


@dataclass
class EmailMessage:
    to: str
    subject: str
    html: str
    text: str
    headers: dict[str, str] = field(default_factory=dict)


def _brand_block() -> str:
    return """
      <tr>
        <td style="padding:36px 40px 0 40px;">
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
            <tr>
              <td style="font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:20px;font-weight:700;letter-spacing:-0.3px;color:#e8f4f8;">
                <span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#38e1c6;margin-right:10px;"></span>EyerType
              </td>
              <td align="right" style="font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#6b8794;">
                Account security
              </td>
            </tr>
          </table>
        </td>
      </tr>
    """


def verification_email(*, username: str, verify_url: str, expires_hours: int) -> EmailMessage:
    """Render the dark, responsive verification email and its text fallback."""
    safe_name = html.escape(username)
    safe_url = html.escape(verify_url, quote=True)
    subject = "Verify your email address — EyerType"

    body_html = f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="dark light" />
    <title>{subject}</title>
  </head>
  <body style="margin:0;padding:0;background:#070d14;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
      Confirm your email to unlock leaderboards, races and achievements on EyerType.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070d14;padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#0d1621;border:1px solid #1c2c3a;border-radius:18px;overflow:hidden;">
            {_brand_block()}
            <tr>
              <td style="padding:28px 40px 0 40px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:26px;line-height:1.25;font-weight:700;color:#f2f8fb;">
                Verify your email address
              </td>
            </tr>
            <tr>
              <td style="padding:14px 40px 0 40px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#a9c0cc;">
                Hi {safe_name},<br />
                Thanks for joining EyerType. Confirm this address to secure your
                account and unlock leaderboard submissions, races and achievements.
              </td>
            </tr>
            <tr>
              <td style="padding:26px 40px 0 40px;">
                <a href="{safe_url}" style="display:inline-block;background:#38e1c6;color:#04141a;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;text-decoration:none;padding:14px 26px;border-radius:10px;">
                  Verify Email Address
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:22px 40px 0 40px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.7;color:#7f97a4;">
                This link expires in {expires_hours} hours and can be used once.
                If the button does not work, copy this secure link into your browser:
              </td>
            </tr>
            <tr>
              <td style="padding:10px 40px 0 40px;">
                <div style="font-family:Consolas,Menlo,monospace;font-size:12px;line-height:1.6;color:#9fd8e8;background:#0a121b;border:1px solid #1c2c3a;border-radius:8px;padding:12px 14px;word-break:break-all;">
                  <a href="{safe_url}" style="color:#9fd8e8;text-decoration:none;">{safe_url}</a>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 40px 0 40px;">
                <div style="font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.6;color:#7f97a4;background:#101c28;border-left:3px solid #2a4a5c;border-radius:6px;padding:12px 16px;">
                  If you did not create an EyerType account, you can safely ignore
                  this email. No one can access your account without the link below.
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:32px 40px 0 40px;">
                <hr style="border:none;border-top:1px solid #1c2c3a;margin:0;" />
              </td>
            </tr>
            <tr>
              <td style="padding:20px 40px 34px 40px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#61798a;">
                EyerType · typing academy and competitive arena<br />
                This is a security message about the address on your account.
              </td>
            </tr>
          </table>
          <div style="max-width:600px;padding:16px 8px 0 8px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:11px;line-height:1.6;color:#3f5563;text-align:center;">
            Sent to the address registered with EyerType. Please do not forward this email.
          </div>
        </td>
      </tr>
    </table>
  </body>
</html>"""

    text = (
        "EyerType\n"
        "=======\n\n"
        "Verify your email address\n\n"
        f"Hi {username},\n\n"
        "Thanks for joining EyerType. Confirm this address to secure your account\n"
        "and unlock leaderboard submissions, races and achievements.\n\n"
        f"Open this secure link to verify (expires in {expires_hours} hours, single use):\n"
        f"{verify_url}\n\n"
        "If you did not create an EyerType account, you can safely ignore this email.\n\n"
        "--\n"
        "EyerType - typing academy and competitive arena\n"
        "This is a security message about the address on your account.\n"
    )

    return EmailMessage(
        to="",
        subject=subject,
        html=body_html,
        text=text,
        headers={"X-Entity-Ref-ID": "eyertype-email-verification"},
    )


def password_reset_email(
    *, username: str, reset_url: str, expires_minutes: int
) -> EmailMessage:
    """Render a password reset email without logging or exposing its token."""
    safe_name = html.escape(username)
    safe_url = html.escape(reset_url, quote=True)
    subject = "Reset your password — EyerType"
    body_html = f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="color-scheme" content="dark light" />
    <title>{subject}</title>
  </head>
  <body style="margin:0;padding:0;background:#070d14;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070d14;padding:32px 12px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#0d1621;border:1px solid #1c2c3a;border-radius:18px;overflow:hidden;">
          {_brand_block()}
          <tr><td style="padding:28px 40px 0;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:26px;line-height:1.25;font-weight:700;color:#f2f8fb;">Reset your password</td></tr>
          <tr><td style="padding:14px 40px 0;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#a9c0cc;">Hi {safe_name}, use the secure link below to choose a new password for your EyerType account.</td></tr>
          <tr><td style="padding:26px 40px 0;"><a href="{safe_url}" style="display:inline-block;background:#e8e8ec;color:#101014;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;text-decoration:none;padding:14px 26px;border-radius:10px;">Reset Password</a></td></tr>
          <tr><td style="padding:22px 40px 0;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.7;color:#7f97a4;">This link expires in {expires_minutes} minutes and can only be used once. If you did not request a reset, you can ignore this message.</td></tr>
          <tr><td style="padding:20px 40px 34px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#61798a;">EyerType · account security</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>"""
    text = (
        "EyerType\n=======\n\n"
        f"Hi {username},\n\n"
        "Use this secure link to reset your password:\n"
        f"{reset_url}\n\n"
        f"The link expires in {expires_minutes} minutes and can only be used once. "
        "If you did not request this, ignore this message.\n"
    )
    return EmailMessage(
        to="",
        subject=subject,
        html=body_html,
        text=text,
        headers={"X-Entity-Ref-ID": "eyertype-password-reset"},
    )


def _provider_from_header() -> str:
    return settings.EMAIL_FROM.strip()


def _post_to_resend(message: EmailMessage) -> None:
    """POST to Resend. Separate function so tests can stub the network.

    Every transport failure (timeout, DNS, TLS, connection reset) is converted
    to EmailDeliveryError. Letting httpx exceptions escape turned a provider
    outage into a 500 for the caller and left the verification token live even
    though no email was ever sent.
    """
    try:
        response = httpx.post(
            RESEND_ENDPOINT,
            headers={
                "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "from": _provider_from_header(),
                "to": [message.to],
                "subject": message.subject,
                "html": message.html,
                "text": message.text,
                "headers": message.headers,
            },
            timeout=10.0,
        )
    except httpx.HTTPError as exc:
        logger.warning(
            "Resend transport failure (%s); account email not sent",
            type(exc).__name__,
        )
        raise EmailDeliveryError("Email provider is unreachable") from exc

    if response.status_code >= 400:
        # Provider error codes are safe to log; the message body may echo the
        # recipient address, so only the status is recorded.
        logger.warning(
            "Resend rejected verification email (status=%s provider=%s)",
            response.status_code,
            response.headers.get("x-request-id", "n/a"),
        )
        raise EmailDeliveryError("Email provider rejected the message")


def send_email(message: EmailMessage) -> None:
    """Deliver one message, or capture it locally when delivery is not configured."""
    if settings.is_test:
        OUTBOX.append(
            {
                "to": message.to,
                "subject": message.subject,
                "html": message.html,
                "text": message.text,
            }
        )
        return

    if not settings.email_delivery_configured:
        if settings.is_production:
            raise EmailNotConfigured("Email delivery is not configured")
        # Local development without Resend credentials: keep the flow testable
        # without printing the verification link into logs.
        OUTBOX.append(
            {
                "to": message.to,
                "subject": message.subject,
                "html": message.html,
                "text": message.text,
            }
        )
        logger.info("Captured account email locally (no Resend key configured)")
        return

    _post_to_resend(message)


def send_verification_email(
    *, to: str, username: str, verify_url: str, expires_hours: int
) -> None:
    message = verification_email(
        username=username, verify_url=verify_url, expires_hours=expires_hours
    )
    message.to = to
    send_email(message)


def send_password_reset_email(
    *, to: str, username: str, reset_url: str, expires_minutes: int
) -> None:
    message = password_reset_email(
        username=username,
        reset_url=reset_url,
        expires_minutes=expires_minutes,
    )
    message.to = to
    send_email(message)
