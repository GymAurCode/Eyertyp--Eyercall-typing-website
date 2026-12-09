import logging
from logging.config import fileConfig

import sqlalchemy as sa

from alembic import context
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import engine_from_config, inspect, pool, text

from app.config import get_settings
from app.database import Base
from app import models  # noqa: F401  (register models)

config = context.config
settings = get_settings()
config.set_main_option("sqlalchemy.url", settings.sqlalchemy_database_url.replace("%", "%%"))

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata
logger = logging.getLogger("alembic.env")

_E5_PREDECESSOR_REVISION = "d4e5f6a7b8c9"
_E5_PREDECESSOR_SCHEMA_OMISSIONS = {
    "missing table bot_profiles",
    "missing column test_results.is_synthetic",
    "missing column test_results.synthetic_batch_id",
    "missing column test_results.competition_approved_at",
    "missing column test_results.competition_approved_by",
    "missing column leaderboard_entries.bot_id",
    "missing index ix_bot_profiles_username on bot_profiles",
    "missing index ix_test_results_is_synthetic on test_results",
    "missing index ix_test_results_synthetic_batch_id on test_results",
    "missing index ix_leaderboard_entries_bot_id on leaderboard_entries",
    "nullability mismatch on leaderboard_entries.user_id",
    "nullability mismatch on leaderboard_entries.result_id",
    "missing foreign key leaderboard_entries.bot_id -> bot_profiles.id",
    "missing foreign key test_results.competition_approved_by -> users.id",
    "missing check constraint ck_leaderboard_entries_participant",
    # Added by the profile picture migration (c9d0e1f2a3b4), which runs after
    # this pre-e5 stamp and creates them.
    "missing column users.avatar_image",
    "missing column users.avatar_mime",
    "missing column users.avatar_version",
    # Added by the email verification migration (b7c1d2e3f4a5), which also
    # runs after the pre-e5 stamp.
    "missing column users.is_email_verified",
    "missing column users.email_verified_at",
    # Added by the Google identity migration after the pre-e5 stamp.
    "missing column users.google_subject",
    "missing index ix_users_google_subject on users",
    # Added by the display-name migration after the pre-e5 stamp.
    "missing column users.display_name",
}


def _command_name() -> str | None:
    cmd_opts = getattr(config, "cmd_opts", None)
    command = getattr(cmd_opts, "cmd", None)
    if isinstance(command, tuple) and command:
        return getattr(command[0], "__name__", None)
    return getattr(command, "__name__", None)


def _is_revision_or_descendant(
    script: ScriptDirectory, revision: str, ancestor: str
) -> bool:
    pending = [revision]
    visited: set[str] = set()
    while pending:
        current_revision = pending.pop()
        if current_revision == ancestor:
            return True
        if current_revision in visited:
            continue
        visited.add(current_revision)
        current = script.get_revision(current_revision)
        if current is None:
            continue
        if isinstance(current.down_revision, str):
            pending.append(current.down_revision)
        elif current.down_revision:
            pending.extend(current.down_revision)
    return False


def _types_compatible(expected, actual, dialect) -> bool:
    if getattr(expected, "_type_affinity", None) != getattr(
        actual, "_type_affinity", None
    ):
        return False
    attributes = ["length", "precision", "scale"]
    if dialect.name == "postgresql":
        attributes.append("timezone")
    return all(
        getattr(expected, attribute, None) is None
        or getattr(actual, attribute, None) is None
        or getattr(expected, attribute, None) == getattr(actual, attribute, None)
        for attribute in attributes
    )


def _schema_differences(connection) -> list[str]:
    """Return structural differences between an existing DB and current models."""
    inspector = inspect(connection)
    differences: list[str] = []

    for table in Base.metadata.sorted_tables:
        if not inspector.has_table(table.name):
            differences.append(f"missing table {table.name}")
            continue

        columns = {
            column["name"]: column for column in inspector.get_columns(table.name)
        }
        for column in table.columns:
            existing = columns.get(column.name)
            if existing is None:
                differences.append(f"missing column {table.name}.{column.name}")
            elif bool(column.nullable) != bool(existing.get("nullable", True)):
                differences.append(f"nullability mismatch on {table.name}.{column.name}")
            elif not _types_compatible(
                column.type, existing["type"], connection.dialect
            ):
                differences.append(f"type mismatch on {table.name}.{column.name}")

        indexes = {
            index["name"]
            for index in inspector.get_indexes(table.name)
            if index["name"]
        }
        for index in table.indexes:
            if index.name and index.name not in indexes:
                differences.append(f"missing index {index.name} on {table.name}")

        actual_foreign_keys = {
            (
                tuple(foreign_key.get("constrained_columns") or ()),
                foreign_key.get("referred_table"),
                tuple(foreign_key.get("referred_columns") or ()),
            )
            for foreign_key in inspector.get_foreign_keys(table.name)
        }
        expected_foreign_keys = {
            (
                tuple(constraint.column_keys),
                next(iter(constraint.elements)).column.table.name,
                tuple(element.column.name for element in constraint.elements),
            )
            for constraint in table.foreign_key_constraints
        }
        for constrained, referred_table, referred_columns in (
            expected_foreign_keys - actual_foreign_keys
        ):
            columns_text = ",".join(constrained)
            differences.append(
                f"missing foreign key {table.name}.{columns_text} -> "
                f"{referred_table}.{','.join(referred_columns)}"
            )

        actual_checks = {
            constraint.get("name")
            for constraint in inspector.get_check_constraints(table.name)
        }
        expected_checks = {
            constraint.name
            for constraint in table.constraints
            if isinstance(constraint, sa.CheckConstraint) and constraint.name
        }
        for name in expected_checks - actual_checks:
            differences.append(f"missing check constraint {name}")

        actual_primary_key = tuple(
            inspector.get_pk_constraint(table.name).get("constrained_columns") or ()
        )
        expected_primary_key = tuple(column.name for column in table.primary_key.columns)
        if actual_primary_key != expected_primary_key:
            differences.append(f"primary key mismatch on {table.name}")

        actual_unique_constraints = {
            tuple(constraint.get("column_names") or ())
            for constraint in inspector.get_unique_constraints(table.name)
        }
        expected_unique_constraints = {
            tuple(constraint.columns.keys())
            for constraint in table.constraints
            if isinstance(constraint, sa.UniqueConstraint)
        }
        for columns_tuple in expected_unique_constraints - actual_unique_constraints:
            differences.append(
                f"missing unique constraint {table.name}({','.join(columns_tuple)})"
            )

    return differences


def _adopt_unversioned_schema(connectable) -> None:
    """Adopt a schema that startup ``create_all`` built before Alembic ran.

    ``init_db`` has historically called ``Base.metadata.create_all()``. That
    creates an unversioned database, so the first ``alembic upgrade`` tries to
    create tables that already exist. If the existing schema matches the
    current models completely and the known earlier data-migration effects are
    present, stamp it at head instead of replaying DDL. If it does not match,
    stop with an actionable error rather than silently skipping migrations or
    failing halfway through CREATE TABLE.
    """
    if _command_name() != "upgrade":
        return

    with connectable.begin() as connection:
        inspector = inspect(connection)
        if inspector.has_table("alembic_version"):
            versions = connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalars().all()
            if versions:
                return

        application_tables = set(inspector.get_table_names()) - {"alembic_version"}
        if not application_tables:
            return

        differences = _schema_differences(connection)
        script = ScriptDirectory.from_config(config)
        head = script.get_current_head()
        if differences and (
            head is None
            or not _is_revision_or_descendant(script, head, "e5f6a7b8c9d0")
            or not set(differences).issubset(_E5_PREDECESSOR_SCHEMA_OMISSIONS)
        ):
            preview = "; ".join(differences[:12])
            more = "" if len(differences) <= 12 else f" (+{len(differences) - 12} more)"
            raise RuntimeError(
                "Database has an unversioned schema that does not match the current "
                "models or the known pre-e5 schema. Refusing to stamp it because "
                "that could skip required migrations. Back up the database and "
                f"inspect the differences (repository head: {head!r}). "
                f"{preview}{more}"
            )

        if head is None:
            return
        coordinator_rows = connection.execute(
            text("SELECT id FROM season_coordinator ORDER BY id")
        ).scalars().all()
        if coordinator_rows != [1]:
            raise RuntimeError(
                "Unversioned schema is missing the required season coordinator "
                "singleton from migration 5e7f8a9b0c1d; refusing to skip its data change."
            )
        duplicate_title_keys = connection.execute(
            text(
                "SELECT count(*) FROM ("
                "SELECT user_id, title_id, season_id FROM user_titles "
                "GROUP BY user_id, title_id, season_id HAVING count(*) > 1"
                ") AS duplicate_keys"
            )
        ).scalar_one()
        if duplicate_title_keys:
            raise RuntimeError(
                "Unversioned schema contains duplicate title ownership rows; "
                "refusing to stamp or modify production data."
            )

        target_revision = (
            _E5_PREDECESSOR_REVISION if differences else head
        )
        MigrationContext.configure(connection).stamp(script, target_revision)
        logger.warning(
            "Adopted pre-existing schema and stamped it at %s", target_revision
        )


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    _adopt_unversioned_schema(connectable)
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
