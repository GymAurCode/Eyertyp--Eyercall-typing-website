"""Preview/apply the one-time 1umermughal competitive seed."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy.exc import SQLAlchemyError

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.database import engine, SessionLocal  # noqa: E402
from app.services.competitive_seed import build_seed_plan, plan_report, seed_competitive_user  # noqa: E402


def _check_migrations() -> None:
    config = Config(str(BACKEND_ROOT / "alembic.ini"))
    script = ScriptDirectory.from_config(config)
    expected = set(script.get_heads())
    with engine.connect() as connection:
        current = set(MigrationContext.configure(connection).get_current_heads())
    if current != expected:
        raise RuntimeError(
            "Database migrations are not at repository head "
            f"(current={sorted(current)!r}, expected={sorted(expected)!r}); "
            "apply reviewed migrations before seeding."
        )


def _preview() -> int:
    plan = build_seed_plan()
    print(
        json.dumps(
            {
                "environment": "preview only; database not contacted",
                "username": "1umermughal",
                "batch_id": "competitive-seed-1umermughal-v1",
                "records": plan_report(plan),
                "deletion_scope": [],
                "existing_account": (
                    "not inspected; apply requires matching account credentials "
                    "and never changes an existing password"
                ),
                "synthetic": True,
                "leaderboard_writes": 30,
                "title": {
                    "title_id": "global_s1_rank1",
                    "season_number": 1,
                    "name": "S1 Global Champion",
                    "ownership_rows": 1,
                    "audit_rows": 1,
                    "equipped_by_seed": False,
                },
            },
            indent=2,
            sort_keys=True,
        )
    )
    return 0


def _apply(refresh_existing: bool = False) -> int:
    settings = get_settings()
    if settings.ENVIRONMENT.strip().lower() != "production":
        print(
            "refused: this one-time command requires ENVIRONMENT=production.",
            file=sys.stderr,
        )
        return 2
    email = os.environ.get("COMPETITIVE_SEED_EMAIL", "").strip()
    password = os.environ.get("COMPETITIVE_SEED_PASSWORD", "")
    if not email or not password:
        print(
            "refused: set COMPETITIVE_SEED_EMAIL and COMPETITIVE_SEED_PASSWORD "
            "in the secure environment.",
            file=sys.stderr,
        )
        return 2

    db = SessionLocal()
    try:
        _check_migrations()
        report = seed_competitive_user(
            db,
            email=email,
            password=password,
            allow_production=True,
            refresh_existing=refresh_existing,
        )
    except (RuntimeError, ValueError) as exc:
        db.rollback()
        print(f"seed refused/failed: {exc}", file=sys.stderr)
        return 1
    except SQLAlchemyError as exc:
        db.rollback()
        print(
            f"database operation failed ({type(exc).__name__}); "
            "connection details are withheld.",
            file=sys.stderr,
        )
        return 1
    finally:
        db.close()
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser("preview", help="print the exact deterministic plan without connecting to a database")
    apply_parser = subparsers.add_parser("apply", help="write the seed once to the configured production database")
    apply_parser.add_argument(
        "--confirm-production",
        action="store_true",
        help="explicitly authorize the production write",
    )
    apply_parser.add_argument(
        "--refresh-existing",
        action="store_true",
        help="replace the scores of an intact existing batch while keeping its rows",
    )
    args = parser.parse_args(argv)
    if args.command == "preview":
        return _preview()
    if not args.confirm_production:
        parser.error("apply requires --confirm-production after reviewing the exact preview")
    return _apply(refresh_existing=args.refresh_existing)


if __name__ == "__main__":
    raise SystemExit(main())
