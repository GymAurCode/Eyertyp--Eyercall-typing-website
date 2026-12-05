"""CLI for staging/test synthetic 1-minute leaderboard verification."""

from __future__ import annotations

import argparse
import json
import os
import sys

# Allow `python scripts/seed_qa_attempts.py` from the backend directory.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import SessionLocal
from app.services.qa_attempts import (
    QA_MAX_ATTEMPTS,
    QA_MIN_ATTEMPTS,
    SyntheticQARefused,
    cleanup_qa_attempts,
    seed_qa_attempts,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    generate = sub.add_parser("generate", help="insert marked QA attempts")
    generate.add_argument("--username", default="1umermughal")
    generate.add_argument("--count", type=int, default=28, choices=range(QA_MIN_ATTEMPTS, QA_MAX_ATTEMPTS + 1))
    generate.add_argument("--batch-id", default=None)
    generate.add_argument("--seed", type=int, default=20260218)
    generate.add_argument("--confirm", action="store_true", help="required to write records")

    cleanup = sub.add_parser("cleanup", help="remove one marked QA batch")
    cleanup.add_argument("--batch-id", required=True)
    cleanup.add_argument("--confirm", action="store_true", help="required to delete records")

    args = parser.parse_args(argv)
    if not args.confirm:
        parser.error("pass --confirm after checking the environment and target database")

    try:
        with SessionLocal() as db:
            if args.command == "generate":
                report = seed_qa_attempts(
                    db,
                    username=args.username,
                    count=args.count,
                    batch_id=args.batch_id,
                    seed=args.seed,
                )
            else:
                report = cleanup_qa_attempts(db, args.batch_id)
    except SyntheticQARefused as exc:
        print(f"refused: {exc}", file=sys.stderr)
        return 2
    except (LookupError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(json.dumps(report, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())