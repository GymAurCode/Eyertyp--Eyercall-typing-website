"""Operator-only: re-derive leaderboard entry seasons from result dates.

Entries written outside the season-aware path can keep ``season_id = NULL``,
which hides them from the season leaderboard even though their results were
set inside a season. This command assigns every entry to the season that
contains its result date (or clears it when the date is outside all seasons).

Usage (run from backend/):

    python scripts/backfill_entry_seasons.py --dry-run
    python scripts/backfill_entry_seasons.py

It never changes scores, usernames, or eligibility flags.
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import SessionLocal  # noqa: E402
from app.models import LeaderboardEntry, Season, TestResult  # noqa: E402


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _season_for(seasons: list[Season], when: datetime) -> Season | None:
    moment = _aware(when)
    for season in seasons:
        if _aware(season.start_at) <= moment < _aware(season.end_at):
            return season
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Report without writing")
    args = parser.parse_args()

    db = SessionLocal()
    try:
        seasons = db.query(Season).order_by(Season.start_at.desc()).all()
        result_dates = dict(db.query(TestResult.id, TestResult.completed_at).all())
        changed = 0
        unchanged = 0
        for entry in db.query(LeaderboardEntry).all():
            when = result_dates.get(entry.result_id) or entry.result_date
            season = _season_for(seasons, when)
            target = season.id if season else None
            if entry.season_id == target:
                unchanged += 1
                continue
            entry.season_id = target
            changed += 1
        if args.dry_run:
            db.rollback()
            print(f"dry run: {changed} entries would change, {unchanged} already correct")
        else:
            db.commit()
            print(f"updated {changed} entries, {unchanged} already correct")
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())