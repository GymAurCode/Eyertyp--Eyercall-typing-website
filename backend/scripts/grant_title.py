"""Operator-only title grant for controlled development/testing.

This is intentionally a local CLI script, not an HTTP endpoint. It writes the same
ownership, audit, and equipment rows the server-authoritative title evaluator
would write, without changing leaderboard results or streaks.

Usage (run from `backend/`):

    ..\\.venv\\Scripts\\python.exe scripts\\grant_title.py \
        --username 1umermughal --season-number 1 --rank 1 --equip

Add `--dry-run` to inspect the change without writing it. The command refuses to
operate if the account or season is missing; it never creates users.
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
from app.models import EquippedTitle, Season, TitleAwardEvent, User, UserTitle  # noqa: E402
from app.services.season import next_season_end_at  # noqa: E402

GRANT_REASON = "development_grant"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--username", required=True, help="Existing account username")
    parser.add_argument("--season-number", type=int, required=True, help="Season that owns the title")
    parser.add_argument("--rank", type=int, default=1, choices=(1,), help="Only the seasonal global No. 1 for now")
    parser.add_argument("--equip", action="store_true", help="Also equip the granted title")
    parser.add_argument("--dry-run", action="store_true", help="Validate and report without writing")
    args = parser.parse_args()

    title_id = f"season_global_rank1_{args.season_number}"
    now = datetime.now(timezone.utc)
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == args.username).first()
        if user is None:
            print(f"No existing account named {args.username!r}; refusing to create one.")
            return 2
        season = db.query(Season).filter(Season.season_number == args.season_number).first()
        if season is None:
            print(f"No season {args.season_number} exists; create the season first.")
            return 2

        expires_at = next_season_end_at(db, season)
        existing = (
            db.query(UserTitle)
            .filter(
                UserTitle.user_id == user.id,
                UserTitle.title_id == title_id,
                UserTitle.season_id == season.id,
            )
            .first()
        )
        if existing is None:
            db.add(
                UserTitle(
                    user_id=user.id,
                    title_id=title_id,
                    season_id=season.id,
                    earned_at=now,
                    expires_at=expires_at,
                    last_verified_at=now,
                )
            )
        elif existing.expires_at is None:
            existing.expires_at = expires_at
        event = (
            db.query(TitleAwardEvent)
            .filter(
                TitleAwardEvent.user_id == user.id,
                TitleAwardEvent.title_id == title_id,
                TitleAwardEvent.season_id == season.id,
                TitleAwardEvent.reason == GRANT_REASON,
            )
            .first()
        )
        if event is None:
            db.add(
                TitleAwardEvent(
                    user_id=user.id,
                    title_id=title_id,
                    season_id=season.id,
                    season_number=season.season_number,
                    reason=GRANT_REASON,
                    expires_at=expires_at,
                    awarded_at=now,
                )
            )
        elif event.expires_at is None:
            event.expires_at = expires_at

        if args.equip:
            equipped = db.get(EquippedTitle, user.id)
            if equipped is None:
                db.add(EquippedTitle(user_id=user.id, title_id=title_id))
            else:
                equipped.title_id = title_id

        action = "dry run" if args.dry_run else "committed"
        print(
            f"{action}: {title_id} -> {user.username} ({user.id}) "
            f"[season={season.id}, equipped={args.equip}]"
        )
        if args.dry_run:
            db.rollback()
        else:
            db.commit()
        return 0
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
