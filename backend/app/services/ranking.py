"""Shared leaderboard ranking helpers for human and AI participants."""

from __future__ import annotations

from sqlalchemy import and_, distinct, exists, func, or_
from sqlalchemy.orm import Session

from app.models import BotProfile, LeaderboardEntry, PrestigeTitle, TestResult, User


def participant_key():
    """A stable key for either a human user or a bot profile."""
    return func.coalesce(LeaderboardEntry.user_id, LeaderboardEntry.bot_id)


def eligible_leaderboard_filters(filters: list) -> list:
    """Apply public eligibility rules, admitting only explicitly approved competition results."""
    return [
        *filters,
        LeaderboardEntry.flagged.is_(False),
        or_(
            LeaderboardEntry.result_id.is_(None),
            ~exists().where(
                and_(
                    TestResult.id == LeaderboardEntry.result_id,
                    or_(
                        TestResult.result_status != "valid",
                        and_(
                            or_(
                                TestResult.is_synthetic.is_(True),
                                TestResult.synthetic_batch_id.is_not(None),
                            ),
                            TestResult.competition_approved_at.is_(None),
                        ),
                    ),
                )
            ),
        ),
    ]


def best_entry_subquery(db: Session, filters: list):
    """One best entry per participant, ordered exactly like the public board."""
    key = participant_key()
    return (
        db.query(
            LeaderboardEntry.id.label("entry_id"),
            key.label("participant_key"),
            func.row_number()
            .over(
                partition_by=key,
                order_by=(
                    LeaderboardEntry.adjusted_wpm.desc(),
                    LeaderboardEntry.result_date.asc(),
                    LeaderboardEntry.id.asc(),
                ),
            )
            .label("entry_rank"),
        )
        .filter(*filters)
        .subquery()
    )


def rank_for_entry(db: Session, best_sq, entry: LeaderboardEntry) -> int:
    """1-based rank for an entry, counting one best result per participant."""
    key = entry.bot_id or entry.user_id
    ahead = (
        db.query(func.count())
        .select_from(LeaderboardEntry)
        .join(best_sq, LeaderboardEntry.id == best_sq.c.entry_id)
        .filter(best_sq.c.entry_rank == 1)
        .filter(
            or_(
                LeaderboardEntry.adjusted_wpm > entry.adjusted_wpm,
                and_(
                    LeaderboardEntry.adjusted_wpm == entry.adjusted_wpm,
                    LeaderboardEntry.result_date < entry.result_date,
                ),
                and_(
                    LeaderboardEntry.adjusted_wpm == entry.adjusted_wpm,
                    LeaderboardEntry.result_date == entry.result_date,
                    best_sq.c.participant_key < key,
                ),
            )
        )
        .scalar()
        or 0
    )
    return ahead + 1


def participant_count(db: Session, filters: list) -> int:
    """Number of distinct human and AI competitors matching the filters."""
    return (
        db.query(func.count(distinct(participant_key())))
        .filter(*filters)
        .scalar()
        or 0
    )


def fetch_best_rows(db: Session, filters: list, limit: int, offset: int = 0):
    """Fetch the visible best entry per participant with display metadata."""
    best_sq = best_entry_subquery(db, filters)
    return (
        db.query(
            LeaderboardEntry,
            User.avatar_url.label("user_avatar_url"),
            PrestigeTitle.current_tier,
            BotProfile.avatar_url.label("bot_avatar_url"),
            BotProfile.bot_title,
            BotProfile.tests_completed,
        )
        .join(best_sq, LeaderboardEntry.id == best_sq.c.entry_id)
        .join(User, LeaderboardEntry.user_id == User.id, isouter=True)
        .join(PrestigeTitle, LeaderboardEntry.user_id == PrestigeTitle.user_id, isouter=True)
        .join(BotProfile, LeaderboardEntry.bot_id == BotProfile.id, isouter=True)
        .filter(best_sq.c.entry_rank == 1)
        .order_by(
            LeaderboardEntry.adjusted_wpm.desc(),
            LeaderboardEntry.result_date.asc(),
            best_sq.c.participant_key.asc(),
        )
        .offset(offset)
        .limit(limit)
        .all()
    )