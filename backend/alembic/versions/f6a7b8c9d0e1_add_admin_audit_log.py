"""add audited admin record changes

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f6a7b8c9d0e1"
down_revision: Union[str, None] = "e5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("admin_audit_logs"):
        op.create_table(
            "admin_audit_logs",
            sa.Column("id", sa.CHAR(length=36), nullable=False),
            sa.Column("admin_user_id", sa.CHAR(length=36), nullable=False),
            sa.Column("action", sa.String(length=64), nullable=False),
            sa.Column("target_type", sa.String(length=32), nullable=False),
            sa.Column("target_id", sa.String(length=64), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("old_values", sa.JSON(), nullable=True),
            sa.Column("new_values", sa.JSON(), nullable=True),
            sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["admin_user_id"], ["users.id"]),
            sa.PrimaryKeyConstraint("id"),
        )
        inspector = sa.inspect(op.get_bind())

    indexes = {index["name"] for index in inspector.get_indexes("admin_audit_logs")}
    if "ix_admin_audit_logs_admin_user_id" not in indexes:
        op.create_index(
            "ix_admin_audit_logs_admin_user_id",
            "admin_audit_logs",
            ["admin_user_id"],
        )
    if "ix_admin_audit_logs_target_id" not in indexes:
        op.create_index(
            "ix_admin_audit_logs_target_id",
            "admin_audit_logs",
            ["target_id"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("admin_audit_logs"):
        return
    audit_count = bind.execute(
        sa.text("SELECT COUNT(*) FROM admin_audit_logs")
    ).scalar_one()
    if audit_count:
        raise RuntimeError(
            "Revision f6a7b8c9d0e1 cannot be downgraded while administrator "
            "audit records exist."
        )
    indexes = {index["name"] for index in inspector.get_indexes("admin_audit_logs")}
    for index_name in (
        "ix_admin_audit_logs_target_id",
        "ix_admin_audit_logs_admin_user_id",
    ):
        if index_name in indexes:
            op.drop_index(index_name, table_name="admin_audit_logs")
    op.drop_table("admin_audit_logs")
