"""add season final standings

Revision ID: b8c9d0e1f2a3
Revises: f7a8b9c0d1e2
Create Date: 2026-12-20 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "b8c9d0e1f2a3"
down_revision = "f7a8b9c0d1e2"
branch_labels = None
depends_on = None

TABLE = "season_final_standings"
INDEXES = (
    ("ix_season_final_standings_season_id", ["season_id"]),
    ("ix_season_final_standings_user_id", ["user_id"]),
    ("ix_season_final_standings_user", ["user_id", "season_id"]),
)


def upgrade() -> None:
    # init_db() calls Base.metadata.create_all(), so a production deployment
    # can reach this revision with the table already present. Complete the
    # half-created schema instead of failing on CREATE TABLE.
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table(TABLE):
        op.create_table(
            TABLE,
            sa.Column("id", sa.CHAR(length=36), nullable=False),
            sa.Column("season_id", sa.CHAR(length=36), nullable=False),
            sa.Column("rank", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.CHAR(length=36), nullable=False),
            sa.Column("wpm", sa.Float(), nullable=False),
            sa.Column("result_date", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["season_id"], ["seasons.id"]),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("season_id", "rank", name="uq_season_final_standing_rank"),
            sa.UniqueConstraint("season_id", "user_id", name="uq_season_final_standing_user"),
        )
        inspector = sa.inspect(op.get_bind())

    existing = {index["name"] for index in inspector.get_indexes(TABLE)}
    for name, columns in INDEXES:
        if name not in existing:
            op.create_index(name, TABLE, columns)


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table(TABLE):
        return
    existing = {index["name"] for index in inspector.get_indexes(TABLE)}
    for name, _columns in reversed(INDEXES):
        if name in existing:
            op.drop_index(name, table_name=TABLE)
    op.drop_table(TABLE)
