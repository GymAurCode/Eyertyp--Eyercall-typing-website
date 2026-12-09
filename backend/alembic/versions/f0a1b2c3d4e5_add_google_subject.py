"""add Google identity subject to users

Revision ID: f0a1b2c3d4e5
Revises: e9f0a1b2c3d4
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f0a1b2c3d4e5"
down_revision: Union[str, None] = "e9f0a1b2c3d4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "google_subject" not in {column["name"] for column in inspector.get_columns("users")}:
        op.add_column("users", sa.Column("google_subject", sa.String(length=255), nullable=True))
    if not any(index["name"] == "ix_users_google_subject" for index in inspector.get_indexes("users")):
        op.create_index("ix_users_google_subject", "users", ["google_subject"], unique=True)


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if any(index["name"] == "ix_users_google_subject" for index in inspector.get_indexes("users")):
        op.drop_index("ix_users_google_subject", table_name="users")
    if "google_subject" in {column["name"] for column in inspector.get_columns("users")}:
        op.drop_column("users", "google_subject")
