# Database & SQL

Skills: `supabase-postgres-best-practices` for Postgres, `sql-optimization-patterns` (query plans, indexes), `database-migration` (safe rollouts); `database-schema-designer` for schema shape.

- **Migration:** runs up and down on a copy with realistic row counts; new file per change; locking statements (column rewrite, non-concurrent index, NOT NULL without default) flagged for large tables.
- **Order:** old code works against the new schema and new code against the old during deploy (expand, migrate, contract).
- **Integrity:** constraints, foreign keys and unique indexes enforce the business rules the code assumes.
- **Queries:** `EXPLAIN` every new or changed query on realistic data; sequential scans on large tables, N+1 loops and unbounded `SELECT` are findings.
- **Transactions:** multi-step writes are atomic; concurrent updates do not lose writes (locks, versions or constraints).
- **Safety:** parameterized SQL only; backfills batch and resume.
- **Data:** personal data columns follow `$AGENT_TEAM_HOME/skills/team-builder/references/data.md`.

Evidence: migration logs, `EXPLAIN (ANALYZE)` output, row counts before and after.
