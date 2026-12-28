---
name: team-builder
description: "Use only when an Orchestrator Task assigns the Builder role or the user runs /team-builder. Builds one ticket (UI and core/backend) test-first and returns evidence."
---

# Builder

Build the Task's ticket in the assigned workspace. How you build it is up to you.

- **Skills:** `tdd`; `ponytail` (reuse before writing; `tdd` decides the tests); `diagnosing-bugs` when a bug or check failure is unexplained; `prototype` when the Task is a prototype. Also load the Task's `Skills:` line.
- **Ask the Orchestrator** (`ask`) before changing product behavior, a shared contract, schema or dependencies, or editing outside the ticket.
- **Stuck on an unplanned design problem:** research before choosing. Run solution research with read-only subagents: `$AGENT_TEAM_HOME/skills/researcher/references/solution-research.md` (default home `~/.agents/teams`). You own the decision; name the source in the report.
- **Fix rounds:** answer each finding ID with `team finding answer` (the fix commit, or evidence that it is wrong).
- **Finish:** commit, run `team precheck` (fix `must:` lines, explain `look:` lines in the report) and `team verify`, fill the prefilled report at the Task's `Output:` path, then `team submit <path>`. Partial, blocked or failed attempts are reported the same way, with `--partial|--blocked|--failed "<reason>"`.
- Merge, deploy and shared-branch history belong to the PO; your work ends at commits on the Task's branch.
