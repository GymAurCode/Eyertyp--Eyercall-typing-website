# Operator scripts

These commands are run by an operator on the host. They are deliberately not
exposed as HTTP endpoints, so no player can award themselves a title.

## Grant a controlled seasonal title

`grant_title.py` gives an **existing** account an ownership row, an audit row,
and (optionally) equips the title. It refuses to create a user or a season, and
it never changes leaderboard entries, rankings, or streaks.

From `backend/`, with the real database in place:

```powershell
..\.venv\Scripts\python.exe scripts\grant_title.py `
  --username 1umermughal --season-number 1 --rank 1 --equip
```

Add `--dry-run` first to validate the account and season without writing. The
command is idempotent: running it twice does not duplicate ownership or audit
rows. `--equip` replaces the currently equipped title, matching the same
one-equipped-title-per-account rule the API enforces.

The script writes `season_global_rank1_<n>` for the supplied season. Today the
only supported seasonal rank is the global No. 1, because that is the one
recognised by the catalogue renderer. Other ranks remain owner-side and
catalogue-driven.

## One-time competitive seed on Railway production

This is a manually invoked, production-only operation. It creates the
`1umermughal` account only if the username and configured email are unused, or
adds the seed batch to that exact existing account only when the configured
email matches and the supplied password authenticates it. An existing account's
password and identity are never changed. The command then creates 30
deterministic results, leaderboard entries, and ownership/audit rows
for the existing Season 1 Global Champion title. Results keep batch ID
`competitive-seed-1umermughal-v1` so integrity checks can still identify the
rows, while the public leaderboard and title badge do not display a seeded
label. The attempts count toward the account's public profile, personal bests,
and statistics like normal tests. The title is not equipped automatically.

The script never deletes or changes an existing account/password. If the
username or email belongs to an unrelated account, the provided credentials
do not authenticate the existing account, or an unexpected partial/altered
seed batch exists, it refuses to proceed without modifying those records. An
intact repeat run is a no-op; incomplete or altered data is refused rather than
repaired. The command verifies that the database is at this deployment's
Alembic head before writing.

Before production, deploy the reviewed application and migrations using the
normal deployment process. In the Railway production backend service, confirm
that these variables are set through Railway's Variables UI (never put the
password in a command or source file):

- `ENVIRONMENT=production`
- `DATABASE_URL` (the existing Railway PostgreSQL connection variable)
- `COMPETITIVE_SEED_EMAIL`
- `COMPETITIVE_SEED_PASSWORD` (the intended account password, stored as a secret)

From a terminal linked to the correct Railway project, first inspect the exact
deterministic plan locally; preview does not contact the database:

```powershell
cd backend
..\.venv\Scripts\python.exe scripts\seed_competitive_user.py preview
```

After confirming the backend service is deployed, migrations are current, the
variables belong to the production backend service, and the preview is
approved, execute the one-time remote command below. Replace
`<backend-service>` with the service's exact Railway name. This version assumes
the Railway service working/root directory is `backend`; if its working
directory is the repository root, use `python backend/scripts/seed_competitive_user.py`
instead. Run this from a terminal linked to the correct Railway project:

```powershell
railway ssh --service <backend-service> --environment production python scripts/seed_competitive_user.py apply --confirm-production
```

This command is not part of the service Start Command or a pre-deploy hook.
`--confirm-production` and `ENVIRONMENT=production` are both required. It
prints created/already-existing status and counts, title status, and skipped
work; connection details and the password are not printed. Railway PostgreSQL
URLs are normalized to the installed psycopg v3 driver.

If an intact 30-result batch already exists and the score plan has changed,
rerun the command with `--refresh-existing`. It updates those rows, their
leaderboard entries, and the account's cached stats/personal bests in place,
preserves the account, title, timestamps, and any organic tests, and refuses if
the batch is incomplete or altered.
## Verify every result for one account

`verify_user_results.py` promotes an account's flagged (`suspicious`) results
to `valid`, closes their review rows, writes any missing leaderboard entries,
and rebuilds the cached statistics and personal bests. It is the same end state
a result reaches when anti-cheat passes, so the account ranks like any other
player. It never creates accounts, edits scores, or awards titles.

From `backend/`, with the real database in place:

```powershell
..\.venv\Scripts\python.exe scripts\verify_user_results.py --username 1umermughal
```

Add `--dry-run` first to see the result, flagged, review, and missing-entry
counts without writing. On Railway, run the same command through `railway ssh`
against the backend service, then reload the leaderboard.

