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
