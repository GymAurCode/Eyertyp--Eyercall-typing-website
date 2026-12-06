"""add user avatar image columns

Revision ID: c9d0e1f2a3b4
Revises: b8c9d0e1f2a3
Create Date: 2026-12-20 13:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = "c9d0e1f2a3b4"
down_revision = "b8c9d0e1f2a3"
branch_labels = None
depends_on = None

TABLE = "users"
COLUMNS = (
    ("avatar_image", sa.LargeBinary()),
    ("avatar_mime", sa.String(length=32)),
)


def upgrade() -> None:
    # init_db() calls Base.metadata.create_all(), so a database built that way
    # can already carry these columns; only add what is missing.
    inspector = sa.inspect(op.get_bind())
    existing = {column["name"] for column in inspector.get_columns(TABLE)}
    for name, column_type in COLUMNS:
        if name not in existing:
            op.add_column(TABLE, sa.Column(name, column_type, nullable=True))
    if "avatar_version" not in existing:
        op.add_column(
            TABLE,
            sa.Column("avatar_version", sa.Integer(), nullable=False, server_default="0"),
        )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {column["name"] for column in inspector.get_columns(TABLE)}
    for name in ("avatar_version", "avatar_mime", "avatar_image"):
        if name in existing:
            op.drop_column(TABLE, name)
