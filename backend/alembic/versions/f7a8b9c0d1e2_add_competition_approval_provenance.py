"""add auditable competition approval fields to test results

Revision ID: f7a8b9c0d1e2
Revises: f6a7b8c9d0e1
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f7a8b9c0d1e2"
down_revision: Union[str, None] = "f6a7b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    columns = {column["name"] for column in inspector.get_columns("test_results")}
    if "competition_approved_at" not in columns:
        op.add_column(
            "test_results",
            sa.Column("competition_approved_at", sa.DateTime(timezone=True), nullable=True),
        )
    if "competition_approved_by" not in columns:
        op.add_column(
            "test_results",
            sa.Column("competition_approved_by", sa.CHAR(length=36), nullable=True),
        )
    inspector = sa.inspect(op.get_bind())
    foreign_keys = {
        constraint.get("name")
        for constraint in inspector.get_foreign_keys("test_results")
    }
    if "fk_test_results_competition_approved_by_users" not in foreign_keys:
        with op.batch_alter_table("test_results") as batch_op:
            batch_op.create_foreign_key(
                "fk_test_results_competition_approved_by_users",
                "users",
                ["competition_approved_by"],
                ["id"],
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("test_results"):
        return
    has_approval = bind.execute(
        sa.text(
            "SELECT COUNT(*) FROM test_results "
            "WHERE competition_approved_at IS NOT NULL "
            "OR competition_approved_by IS NOT NULL"
        )
    ).scalar_one()
    if has_approval:
        raise RuntimeError(
            "Revision f7a8b9c0d1e2 cannot be downgraded while competition "
            "approval records exist."
        )
    foreign_keys = {
        constraint.get("name")
        for constraint in inspector.get_foreign_keys("test_results")
    }
    columns = {column["name"] for column in inspector.get_columns("test_results")}
    with op.batch_alter_table("test_results") as batch_op:
        if "fk_test_results_competition_approved_by_users" in foreign_keys:
            batch_op.drop_constraint(
                "fk_test_results_competition_approved_by_users",
                type_="foreignkey",
            )
        if "competition_approved_by" in columns:
            batch_op.drop_column("competition_approved_by")
        if "competition_approved_at" in columns:
            batch_op.drop_column("competition_approved_at")
