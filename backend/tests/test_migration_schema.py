"""Deployment-schema regression tests for the AI opponent migration.

Production can reach this migration with ``bot_profiles`` already present:
``init_db()`` calls ``Base.metadata.create_all()``, which creates missing tables
but never alters existing ones.  The migration must complete that half-created
schema rather than failing on ``CREATE TABLE bot_profiles``.
"""

from __future__ import annotations

import os
import sqlite3
import subprocess
import sys
from pathlib import Path


BACKEND = Path(__file__).resolve().parents[1]


def _run_python_raw(args: list[str], database: Path) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{database.as_posix()}"
    env["ENVIRONMENT"] = "test"
    return subprocess.run(
        [sys.executable, *args],
        cwd=BACKEND,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )


def _run_python(args: list[str], database: Path) -> subprocess.CompletedProcess[str]:
    result = _run_python_raw(args, database)
    assert result.returncode == 0, result.stdout + result.stderr
    return result


def test_ai_migration_repairs_a_startup_created_bot_table(tmp_path: Path):
    database = tmp_path / "production_like.db"

    # Reproduce the deployed database: the previous Alembic head is recorded,
    # then normal API startup creates the new BotProfile table via create_all.
    _run_python(["-m", "alembic", "upgrade", "d4e5f6a7b8c9"], database)
    _run_python(
        ["-c", "from app.database import init_db; init_db()"],
        database,
    )

    with sqlite3.connect(database) as connection:
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }
        assert "bot_profiles" in tables
        leaderboard_columns = {
            row[1] for row in connection.execute("PRAGMA table_info(leaderboard_entries)")
        }
        assert "bot_id" not in leaderboard_columns
        test_columns = {
            row[1] for row in connection.execute("PRAGMA table_info(test_results)")
        }
        assert "is_synthetic" not in test_columns

    _run_python(["-m", "alembic", "upgrade", "head"], database)

    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone() == (
            "f1a2b3c4d5e",
        )
        leaderboard_columns = {
            row[1] for row in connection.execute("PRAGMA table_info(leaderboard_entries)")
        }
        assert {"user_id", "result_id", "bot_id"} <= leaderboard_columns
        test_columns = {
            row[1] for row in connection.execute("PRAGMA table_info(test_results)")
        }
        assert {
            "is_synthetic",
            "synthetic_batch_id",
            "competition_approved_at",
            "competition_approved_by",
        } <= test_columns
        indexes = {
            row[1] for row in connection.execute("PRAGMA index_list(leaderboard_entries)")
        }
        assert "ix_leaderboard_entries_bot_id" in indexes
        assert connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' "
            "AND name = 'admin_audit_logs'"
        ).fetchone() == ("admin_audit_logs",)
        table_sql = connection.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leaderboard_entries'"
        ).fetchone()[0]
        assert "ck_leaderboard_entries_participant" in table_sql


def test_upgrade_adopts_complete_create_all_schema_without_replaying_ddl(
    tmp_path: Path,
):
    database = tmp_path / "prebaked.db"

    # init_db() creates every current table but no alembic_version row. This is
    # the state that made the initial migration fail with "already exists".
    _run_python(["-c", "from app.database import init_db; init_db()"], database)
    with sqlite3.connect(database) as connection:
        connection.execute("INSERT INTO season_coordinator (id) VALUES (1)")
        connection.commit()
    _run_python(["-m", "alembic", "upgrade", "head"], database)

    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone() == (
            "f1a2b3c4d5e",
        )
        assert connection.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'users'"
        ).fetchone() == (1,)


def test_release_migration_preserves_tables_and_rows_created_during_startup(
    tmp_path: Path,
):
    database = tmp_path / "release_tables_precreated.db"
    _run_python(["-m", "alembic", "upgrade", "b7c1d2e3f4a5"], database)
    _run_python(["-c", "from app.database import init_db; init_db()"], database)
    _run_python(
        [
            "-c",
            (
                "import uuid\n"
                "from app.database import engine\n"
                "from app.models import ReleaseUpdate, ReleaseUpdateEntry\n"
                "from sqlalchemy.orm import Session\n"
                "admin_id = str(uuid.uuid4())\n"
                "with engine.begin() as connection:\n"
                "    connection.exec_driver_sql(\n"
                "        'INSERT INTO users (id, username, email, password_hash, role, is_active, created_at) '\n"
                "        'VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)',\n"
                "        (admin_id, 'release-migration-admin', "
                "'release-migration@example.com', 'test-hash', 'admin', 1),\n"
                "    )\n"
                "with Session(engine) as db:\n"
                "    release = ReleaseUpdate(title='Keep this release', version='1.0.0', "
                "created_by=admin_id)\n"
                "    release.entries = [ReleaseUpdateEntry(category='Bug Fix', "
                "description='Keep this entry', display_order=0)]\n"
                "    db.add(release)\n"
                "    db.commit()\n"
            ),
        ],
        database,
    )

    _run_python(["-m", "alembic", "upgrade", "head"], database)

    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone() == (
            "f1a2b3c4d5e",
        )
        assert connection.execute(
            "SELECT title FROM release_updates WHERE version = '1.0.0'"
        ).fetchone() == ("Keep this release",)
        assert connection.execute(
            "SELECT description FROM release_update_entries"
        ).fetchone() == ("Keep this entry",)


def test_upgrade_refuses_to_skip_missing_season_coordinator_data_migration(
    tmp_path: Path,
):
    database = tmp_path / "missing_coordinator.db"
    _run_python(["-c", "from app.database import init_db; init_db()"], database)

    result = _run_python_raw(["-m", "alembic", "upgrade", "head"], database)

    assert result.returncode != 0
    assert "missing the required season coordinator singleton" in (
        result.stdout + result.stderr
    )
    with sqlite3.connect(database) as connection:
        assert connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' "
            "AND name = 'alembic_version'"
        ).fetchone() is None


def test_upgrade_adopts_pre_e5_schema_then_applies_e5_without_losing_bot_data(
    tmp_path: Path,
):
    database = tmp_path / "pre_e5_unversioned.db"
    _run_python(["-m", "alembic", "upgrade", "d4e5f6a7b8c9"], database)
    # This revision predates email verification, so those columns do not exist yet.
    with sqlite3.connect(database) as connection:
        user_columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
        assert "is_email_verified" not in user_columns
        assert "email_verified_at" not in user_columns
    _run_python(
        ["-c", "from app.database import init_db; init_db()"],
        database,
    )
    with sqlite3.connect(database) as connection:
        # init_db() creates the new table but cannot alter existing tables, which
        # is exactly the half-migrated schema the adoption step must repair.
        assert connection.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' "
            "AND name = 'email_verification_tokens'"
        ).fetchone() == (1,)
    _run_python(
        [
            "-c",
            (
                "from app.database import SessionLocal\n"
                "from app.models import BotProfile\n"
                "db = SessionLocal()\n"
                "db.add(BotProfile(username='preserve-me', bot_title='Test bot', "
                "skill_level='beginner', base_wpm=20, base_accuracy=90))\n"
                "db.commit()\n"
                "db.close()\n"
            ),
        ],
        database,
    )
    with sqlite3.connect(database) as connection:
        connection.execute("DROP TABLE alembic_version")
        connection.commit()

    _run_python(["-m", "alembic", "upgrade", "head"], database)

    with sqlite3.connect(database) as connection:
        assert connection.execute("SELECT version_num FROM alembic_version").fetchone() == (
            "f1a2b3c4d5e",
        )
        assert connection.execute(
            "SELECT username FROM bot_profiles WHERE username = 'preserve-me'"
        ).fetchone() == ("preserve-me",)
        test_columns = {
            row[1] for row in connection.execute("PRAGMA table_info(test_results)")
        }
        assert {"is_synthetic", "synthetic_batch_id"} <= test_columns
        user_columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
        assert {"is_email_verified", "email_verified_at", "display_name"} <= user_columns
        assert connection.execute(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' "
            "AND name = 'email_verification_tokens'"
        ).fetchone() == (1,)


def test_upgrade_refuses_incomplete_unversioned_schema(tmp_path: Path):
    database = tmp_path / "incomplete.db"
    _run_python(["-c", "from app.database import init_db; init_db()"], database)
    with sqlite3.connect(database) as connection:
        connection.execute("DROP TABLE learning_courses")
        connection.commit()

    result = _run_python_raw(["-m", "alembic", "upgrade", "head"], database)

    assert result.returncode != 0
    assert "unversioned schema that does not match the current models" in (
        result.stdout + result.stderr
    )
    assert "missing table learning_courses" in (result.stdout + result.stderr)
    with sqlite3.connect(database) as connection:
        tables = {
            row[0]
            for row in connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }
    assert "alembic_version" not in tables


def test_ai_migration_downgrade_refuses_without_losing_bot_or_synthetic_data(
    tmp_path: Path,
):
    database = tmp_path / "downgrade_provenance.db"
    _run_python(["-m", "alembic", "upgrade", "head"], database)
    _run_python(
        [
            "-c",
            (
                "from datetime import datetime, timezone\n"
                "from app.database import SessionLocal\n"
                "from app.models import BotProfile, TestResult, TestSession, User\n"
                "from app.security import hash_password\n"
                "db = SessionLocal()\n"
                "now = datetime.now(timezone.utc)\n"
                "db.add(BotProfile(username='migration-bot', bot_title='Test bot', "
                "skill_level='beginner', base_wpm=20, base_accuracy=90))\n"
                "user = User(username='migration-user', email='migration@example.com', "
                "password_hash=hash_password('not-a-production-password'), role='user')\n"
                "db.add(user)\n"
                "db.flush()\n"
                "session = TestSession(user_id=user.id, mode='time', duration_seconds=30, "
                "language='en', punctuation=False, numbers=False, stop_on_error=False, "
                "expected_text='test', text_hash='migration-test', started_at=now, "
                "status='completed', completed_at=now)\n"
                "db.add(session)\n"
                "db.flush()\n"
                "db.add(TestResult(user_id=user.id, session_id=session.id, mode='time', "
                "duration_seconds=30, language='en', punctuation=False, numbers=False, "
                "raw_wpm=1, adjusted_wpm=1, accuracy=100, consistency=100, elapsed_ms=1000, "
                "started_at=now, completed_at=now, is_synthetic=True, "
                "synthetic_batch_id='migration-provenance'))\n"
                "db.commit()\n"
                "db.close()\n"
            ),
        ],
        database,
    )

    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{database.as_posix()}"
    env["ENVIRONMENT"] = "test"
    downgrade = subprocess.run(
        [sys.executable, "-m", "alembic", "downgrade", "d4e5f6a7b8c9"],
        cwd=BACKEND,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )
    assert downgrade.returncode != 0
    assert "downgrading could delete pre-existing bot_profiles rows" in (
        downgrade.stdout + downgrade.stderr
    )

    with sqlite3.connect(database) as connection:
        assert connection.execute(
            "SELECT username FROM bot_profiles WHERE username = 'migration-bot'"
        ).fetchone() == ("migration-bot",)
        assert connection.execute(
            "SELECT synthetic_batch_id FROM test_results WHERE synthetic_batch_id = "
            "'migration-provenance'"
        ).fetchone() == ("migration-provenance",)
        test_columns = {
            row[1] for row in connection.execute("PRAGMA table_info(test_results)")
        }
        assert {"is_synthetic", "synthetic_batch_id"} <= test_columns


def test_admin_audit_migration_downgrade_preserves_audit_records(tmp_path: Path):
    database = tmp_path / "admin_audit_downgrade.db"
    _run_python(["-m", "alembic", "upgrade", "head"], database)
    with sqlite3.connect(database) as connection:
        connection.execute(
            "INSERT INTO admin_audit_logs "
            "(id, admin_user_id, action, target_type, target_id, reason, "
            "old_values, new_values, occurred_at, created_at) "
            "VALUES ('audit-id', 'admin-id', 'test', 'result', 'result-id', "
            "'migration test', NULL, NULL, '2026-01-01', '2026-01-01')"
        )
        connection.commit()

    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{database.as_posix()}"
    env["ENVIRONMENT"] = "test"
    downgrade = subprocess.run(
        [sys.executable, "-m", "alembic", "downgrade", "e5f6a7b8c9d0"],
        cwd=BACKEND,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )
    assert downgrade.returncode != 0
    assert "cannot be downgraded while administrator audit records exist" in (
        downgrade.stdout + downgrade.stderr
    )
    with sqlite3.connect(database) as connection:
        assert connection.execute(
            "SELECT id FROM admin_audit_logs WHERE id = 'audit-id'"
        ).fetchone() == ("audit-id",)