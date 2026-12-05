"""add title ownership expiry and daily leaderboard snapshots

Revision ID: d4e5f6a7b8c9
Revises: 5e7f8a9b0c1d
Create Date: 2026-12-04 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "d4e5f6a7b8c9"
down_revision = "5e7f8a9b0c1d"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Older ownership rows predate the unique rule. Keep the earliest award
    # for any duplicate (user, title, season) tuple before adding the
    # constraint so an existing production database can migrate safely.
    bind = op.get_bind()
    rows = bind.execute(
        sa.text(
            "SELECT id, user_id, title_id, season_id, earned_at "
            "FROM user_titles ORDER BY earned_at ASC, id ASC"
        )
    ).fetchall()
    seen: set[tuple[str, str, str]] = set()
    for row in rows:
        key = (row.user_id, row.title_id, row.season_id or "")
        if key in seen:
            bind.execute(sa.text("DELETE FROM user_titles WHERE id = :id"), {"id": row.id})
        else:
            seen.add(key)

    with op.batch_alter_table("user_titles") as batch_op:
        batch_op.add_column(sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("renewed_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("last_verified_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_unique_constraint(
            "uq_user_title_ownership", ["user_id", "title_id", "season_id"]
        )

    op.create_index(
        "uq_user_title_global",
        "user_titles",
        ["user_id", "title_id"],
        unique=True,
        sqlite_where=sa.text("season_id IS NULL"),
        postgresql_where=sa.text("season_id IS NULL"),
    )

    op.create_table(
        "daily_leaderboard_snapshots",
        sa.Column("id", sa.CHAR(length=36), nullable=False),
        sa.Column("snapshot_date", sa.String(length=10), nullable=False),
        sa.Column("board_key", sa.String(length=24), nullable=False),
        sa.Column("mode", sa.String(length=16), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=True),
        sa.Column("word_count", sa.Integer(), nullable=True),
        sa.Column("language", sa.String(length=8), nullable=True),
        sa.Column("season_id", sa.CHAR(length=36), nullable=True),
        sa.Column("rank", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.CHAR(length=36), nullable=False),
        sa.Column("username", sa.String(length=32), nullable=False),
        sa.Column("avatar_url", sa.String(length=512), nullable=True),
        sa.Column("wpm", sa.Float(), nullable=False),
        sa.Column("accuracy", sa.Float(), nullable=False),
        sa.Column("result_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["season_id"], ["seasons.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "snapshot_date", "board_key", "rank", name="uq_snapshot_date_board_rank"
        ),
    )
    op.create_index("ix_daily_leaderboard_snapshots_snapshot_date", "daily_leaderboard_snapshots", ["snapshot_date"])
    op.create_index("ix_daily_leaderboard_snapshots_board_key", "daily_leaderboard_snapshots", ["board_key"])
    op.create_index("ix_daily_leaderboard_snapshots_season_id", "daily_leaderboard_snapshots", ["season_id"])
    op.create_index("ix_daily_leaderboard_snapshots_user_id", "daily_leaderboard_snapshots", ["user_id"])
    op.create_index("ix_snapshots_lookup", "daily_leaderboard_snapshots", ["snapshot_date", "board_key", "rank"])
    op.create_index("ix_snapshots_season_user", "daily_leaderboard_snapshots", ["season_id", "board_key", "user_id"])

    op.create_table(
        "title_award_events",
        sa.Column("id", sa.CHAR(length=36), nullable=False),
        sa.Column("user_id", sa.CHAR(length=36), nullable=False),
        sa.Column("title_id", sa.String(length=64), nullable=False),
        sa.Column("season_id", sa.CHAR(length=36), nullable=True),
        sa.Column("season_number", sa.Integer(), nullable=True),
        sa.Column("snapshot_date", sa.String(length=10), nullable=True),
        sa.Column("reason", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("awarded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["season_id"], ["seasons.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id", "title_id", "season_id", "reason", name="uq_title_award_event"
        ),
    )
    op.create_index(
        "uq_title_award_event_global",
        "title_award_events",
        ["user_id", "title_id", "reason"],
        unique=True,
        sqlite_where=sa.text("season_id IS NULL"),
        postgresql_where=sa.text("season_id IS NULL"),
    )
    op.create_index("ix_title_award_events_user_id", "title_award_events", ["user_id"])
    op.create_index("ix_title_award_events_title_id", "title_award_events", ["title_id"])
    op.create_index("ix_title_award_events_season_id", "title_award_events", ["season_id"])
    op.create_index("ix_title_award_events_user", "title_award_events", ["user_id", "awarded_at"])


def downgrade() -> None:
    op.drop_table("title_award_events")
    op.drop_table("daily_leaderboard_snapshots")
    op.drop_index("uq_user_title_global", table_name="user_titles")
    with op.batch_alter_table("user_titles") as batch_op:
        batch_op.drop_constraint("uq_user_title_ownership", type_="unique")
        batch_op.drop_column("last_verified_at")
        batch_op.drop_column("renewed_at")
        batch_op.drop_column("expires_at")
