"""Operator-only: verify every stored result for one account.

Flagged (suspicious) results are promoted to valid, their review rows are
closed, missing leaderboard entries are written, and the cached statistics and
personal bests are rebuilt. This is the same state a result reaches when it
passes anti-cheat, so the account looks and ranks like any other player.

Usage (run from backend/):

    ..\\.venv\\Scripts\\python.exe scripts\\verify_user_results.py --username 1umermughal

Add --dry-run to print the planned counts without writing. The command never
creates accounts, changes scores, or awards titles.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from sqlalchemy import func

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import SessionLocal  # noqa: E402
from app.models import LeaderboardEntry, SuspiciousResult, TestResult, User  # noqa: E402
from app.services import stats as stats_service  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--username", required=True, help="Existing account username")
    parser.add_argument("--dry-run", action="store_true", help="Report without writing")
    args = parser.parse_args()

    db = SessionLocal()
    try:
        user = (
            db.query(User)
            .filter(func.lower(User.username) == args.username.lower())
            .one_or_none()
        )
        if user is None:
            print(f"Account {args.username!r} not found; nothing changed.")
            return 1

        results = (
            db.query(TestResult)
            .filter(TestResult.user_id == user.id)
            .order_by(TestResult.completed_at.asc(), TestResult.id.asc())
            .all()
        )
        flagged = [row for row in results if row.result_status != "valid"]
        reviews = (
            db.query(SuspiciousResult)
            .filter(SuspiciousResult.user_id == user.id)
            .all()
        )
        existing_entry_ids = {
            entry_id
            for (entry_id,) in db.query(LeaderboardEntry.result_id)
            .filter(LeaderboardEntry.user_id == user.id)
            .all()
        }
        missing_entries = [
            row
            for row in results
            if row.result_status == "valid" and row.id not in existing_entry_ids
        ]

        print(
            f"{user.username}: {len(results)} results, "
            f"{len(flagged)} flagged, {len(reviews)} review rows, "
            f"{len(missing_entries)} missing leaderboard entries"
        )
        if args.dry_run:
            print("Dry run; nothing written.")
            return 0

        for row in flagged:
            row.result_status = "valid"
            row.rejection_reasons = None
            row.is_perfect = row.accuracy >= 99.99 and row.incorrect_chars == 0
        for row in reviews:
            row.reviewed = True
            row.reviewed_by = None

        db.flush()

        added = 0
        for row in results:
            if row.result_status != "valid" or row.id in existing_entry_ids:
                continue
            stats_service.add_leaderboard_entry(db, row, user.username)
            added += 1

        stats_service.rebuild_user_aggregates(db, user.id)
        db.commit()

        print(
            f"Verified {len(flagged)} results, closed {len(reviews)} reviews, "
            f"added {added} leaderboard entries, rebuilt stats."
        )
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
