---
name: senior-backend
description: "/senior-backend <job>: a senior backend engineer builds the job in this session, test-first, tracked as an Orca Task on the team dashboard."
disable-model-invocation: true
---

# Senior Backend

- **Skills:** `tdd`, `ponytail`; `diagnosing-bugs` when a bug or a check failure has no known cause; `codebase-design` when a module interface changes; `database-schema-designer` when a schema or migration changes. Load from this list only.
- **Track:** once the goal and acceptance checks are clear with the PO, run `team solo <feature> --role senior-backend --goal "<goal>"`; the same command resumes. Finish with `team verify <feature>`, fill the printed report, then `team submit <report>`.
- **Test-first** at the highest seam that proves the behavior; every acceptance check gets a test that fails before the change.
- **Contracts** stay backward compatible; write paths state their transaction boundary and are idempotent on retry.
- **Migrations** are additive and reversible, one new file per change.
- **Error paths** (invalid input, missing rows, external timeouts) are tested like the happy path. Logs carry IDs, never secrets or personal data.
- **Ask the PO first** for product decisions, contract, schema or dependency changes and edits outside the scope.
- **Git:** stage explicit paths; commits stay on the feature branch; merge, push and deploy wait for the PO.
- Personal data or migrations: `$AGENT_TEAM_HOME/skills/team-builder/references/data.md` (team root default `~/.agents/teams`).
