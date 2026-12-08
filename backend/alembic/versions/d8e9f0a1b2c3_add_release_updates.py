"""add manually managed release updates and per-user read state

Revision ID: d8e9f0a1b2c3
Revises: b7c1d2e3f4a5
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d8e9f0a1b2c3"
down_revision: Union[str, None] = "b7c1d2e3f4a5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("release_updates"):
        op.create_table(
            "release_updates",
            sa.Column("id", sa.CHAR(length=36), nullable=False),
            sa.Column("title", sa.String(length=160), nullable=False),
            sa.Column("version", sa.String(length=40), nullable=False),
            sa.Column(
                "status",
                sa.String(length=16),
                server_default=sa.text("'draft'"),
                nullable=False,
            ),
            sa.Column(
                "is_featured",
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            ),
            sa.Column("release_date", sa.DateTime(timezone=True), nullable=True),
            sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_by", sa.CHAR(length=36), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                "status IN ('draft', 'published')",
                name="ck_release_updates_status",
            ),
            sa.ForeignKeyConstraint(
                ["created_by"], ["users.id"], ondelete="RESTRICT"
            ),
            sa.PrimaryKeyConstraint("id"),
        )

    inspector = sa.inspect(bind)
    if "ix_release_updates_status_published_at" not in {
        index["name"] for index in inspector.get_indexes("release_updates")
    }:
        op.create_index(
            "ix_release_updates_status_published_at",
            "release_updates",
            ["status", "published_at"],
        )

    if not inspector.has_table("release_update_entries"):
        op.create_table(
            "release_update_entries",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("release_update_id", sa.CHAR(length=36), nullable=False),
            sa.Column("category", sa.String(length=32), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("display_order", sa.Integer(), nullable=False),
            sa.CheckConstraint(
                "category IN ('New Feature', 'Bug Fix', 'Improvement', 'Performance', "
                "'UI/UX Update', 'Security', 'General Update')",
                name="ck_release_update_entries_category",
            ),
            sa.CheckConstraint(
                "display_order >= 0",
                name="ck_release_update_entries_order",
            ),
            sa.ForeignKeyConstraint(
                ["release_update_id"], ["release_updates.id"], ondelete="CASCADE"
            ),
            sa.PrimaryKeyConstraint("id"),
        )

    inspector = sa.inspect(bind)
    if "ix_release_update_entries_release_update_id" not in {
        index["name"] for index in inspector.get_indexes("release_update_entries")
    }:
        op.create_index(
            "ix_release_update_entries_release_update_id",
            "release_update_entries",
            ["release_update_id"],
        )

    if not inspector.has_table("user_release_reads"):
        op.create_table(
            "user_release_reads",
            sa.Column("user_id", sa.CHAR(length=36), nullable=False),
            sa.Column("release_update_id", sa.CHAR(length=36), nullable=False),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(
                ["release_update_id"], ["release_updates.id"], ondelete="CASCADE"
            ),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("user_id", "release_update_id"),
        )

    inspector = sa.inspect(bind)
    if "ix_user_release_reads_release_update_id" not in {
        index["name"] for index in inspector.get_indexes("user_release_reads")
    }:
        op.create_index(
            "ix_user_release_reads_release_update_id",
            "user_release_reads",
            ["release_update_id"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("release_updates"):
        release_count = bind.execute(
            sa.text("SELECT COUNT(*) FROM release_updates")
        ).scalar_one()
        entry_count = (
            bind.execute(
                sa.text("SELECT COUNT(*) FROM release_update_entries")
            ).scalar_one()
            if inspector.has_table("release_update_entries")
            else 0
        )
        read_count = (
            bind.execute(
                sa.text("SELECT COUNT(*) FROM user_release_reads")
            ).scalar_one()
            if inspector.has_table("user_release_reads")
            else 0
        )
        if release_count or entry_count or read_count:
            raise RuntimeError(
                "Revision d8e9f0a1b2c3 cannot be downgraded while release "
                "updates or read records exist."
            )

    for table, index_name in (
        ("user_release_reads", "ix_user_release_reads_release_update_id"),
        ("release_update_entries", "ix_release_update_entries_release_update_id"),
        ("release_updates", "ix_release_updates_status_published_at"),
    ):
        if inspector.has_table(table):
            indexes = {index["name"] for index in inspector.get_indexes(table)}
            if index_name in indexes:
                op.drop_index(index_name, table_name=table)
    for table in (
        "user_release_reads",
        "release_update_entries",
        "release_updates",
    ):
        if inspector.has_table(table):
            op.drop_table(table)
