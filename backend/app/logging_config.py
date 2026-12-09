"""Redact credentials from every log record before it is formatted.

Verification and password-reset links carry a single-use token in the query
string, for example ``/api/auth/verify-email?token=<secret>``. Uvicorn's access
log writes the full request target, so a link a real user opens would land in
Railway's log stream, where anyone with dashboard access can read it for the
whole retention window. The token is short lived and single use, but leaking it
still hands over the ability to verify an account or reset its password.

Rather than switching access logs off (which loses the most useful production
signal there is), the sensitive query parameters are rewritten in place before
the record is rendered. Access lines stay useful::

    127.0.0.1:57371 - "GET /api/auth/verify-email?token=[REDACTED] HTTP/1.1" 200

The redaction is installed as a :class:`logging.LogRecord` factory, so it applies
to records from every logger and every handler -- uvicorn access/error logs,
application loggers, and anything a dependency logs -- without depending on how
the process was configured (``--log-config``, Railway's stdout capture, pytest).
"""

from __future__ import annotations

import logging
import re
from typing import Any, Mapping

REDACTED = "[REDACTED]"

# Query parameters whose value must never be written to a log. Matched
# case-insensitively by name; the value is replaced, the name is kept so the
# log line still shows which parameter was involved.
SENSITIVE_QUERY_PARAMETERS = (
    "token",
    "verification_token",
    "access_token",
    "refresh_token",
    "id_token",
    "password",
    "secret",
    "api_key",
    "apikey",
    "signature",
    "code",
)

__all__ = [
    "REDACTED",
    "redact_secrets",
    "install_log_redaction",
]

_PARAM_ALTERNATION = "|".join(SENSITIVE_QUERY_PARAMETERS)

# Matches "?token=abc&x=1" or "&password=hunter2" inside any string. The value
# stops at the next parameter separator, whitespace, or quote so the rest of the
# log line survives intact.
_SENSITIVE_QUERY = re.compile(
    r"(?i)([?&](?:" + _PARAM_ALTERNATION + r")=)[^&\s\"'<>]*"
)


def redact_secrets(value: str) -> str:
    """Return ``value`` with sensitive query-string values masked."""
    if not value or "=" not in value:
        return value
    return _SENSITIVE_QUERY.sub(lambda match: match.group(1) + REDACTED, value)


def _redact_args(args: Any) -> Any:
    """Redact the string parts of a LogRecord ``args`` payload.

    Uvicorn logs access lines as ``logger.info('%s - "%s %s HTTP/%s" %d',
    client, method, path, version, status)``; the request target is argument 2.
    Redacting the arguments (not the rendered message) keeps them compatible
    with uvicorn's AccessFormatter, and also covers any other logger that
    passes a URL as an argument.
    """
    if isinstance(args, tuple):
        return tuple(redact_secrets(item) if isinstance(item, str) else item for item in args)
    if isinstance(args, Mapping):
        return {
            key: (redact_secrets(item) if isinstance(item, str) else item)
            for key, item in args.items()
        }
    if isinstance(args, str):
        return redact_secrets(args)
    return args


def redact_record(record: logging.LogRecord) -> logging.LogRecord:
    """Redact one record in place. Never raises; logging must not break the app."""
    try:
        if isinstance(record.msg, str):
            record.msg = redact_secrets(record.msg)
        if record.args:
            record.args = _redact_args(record.args)  # type: ignore[assignment]
        if record.exc_info and not record.exc_text:
            # Render the traceback now so a URL that only appears inside an
            # exception message is redacted too. Handlers reuse exc_text, so
            # this costs nothing extra on the error path.
            record.exc_text = redact_secrets(
                logging.Formatter().formatException(record.exc_info)
            )
        if record.exc_text:
            record.exc_text = redact_secrets(record.exc_text)
    except Exception:  # pragma: no cover - defensive
        pass
    return record


_installed = False


def _redacting_factory(previous: Any) -> Any:
    def factory(*args: Any, **kwargs: Any) -> logging.LogRecord:
        return redact_record(previous(*args, **kwargs))

    return factory


def install_log_redaction() -> None:
    """Install redaction for every log record in this process.

    Idempotent: the factory is chained exactly once per process, so importing
    the application more than once (tests, workers) does not stack filters.
    """
    global _installed
    if _installed:
        return
    previous = logging.getLogRecordFactory()
    logging.setLogRecordFactory(_redacting_factory(previous))
    _installed = True
