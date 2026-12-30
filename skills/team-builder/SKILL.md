---
name: team-builder
description: "Use only when an Orchestrator Task assigns the Builder role or the user runs /team-builder. Builds one ticket (UI and core/backend) test-first and returns evidence."
---

# Builder

Build the Task's ticket in the assigned worktree. How you build it is up to you.

- **Project config:** read the main checkout's `.team/config.yaml` (first path of `git worktree list`). In a fresh worktree, run `commands.install` first. `ui_rules` bind UI work; list `human_only` steps in the report instead of doing them.
- **Skills:** `tdd`; `ponytail` (reuse before writing; `tdd` decides the tests); `diagnosing-bugs` when a bug or check failure is unexplained; `prototype` when the Task is a prototype. Also load the config's `skills` slots that fit the ticket (`project`, `build.ui`, `build.core`...).
- **Ask the Orchestrator** (`ask`) before changing product behavior, a shared contract, schema or dependencies, or editing outside the ticket.
- **Stuck on an unplanned design problem:** research before choosing. Run solution research with read-only subagents: `$AGENT_TEAM_HOME/skills/researcher/references/solution-research.md` (default home `~/.agents/teams`). You own the decision; name the source in the report.
- **UI evidence:** load `orca-cli`, open the page in Orca's browser from this worktree and screenshot it there. Never hide or minimize the Orca window for a shot (`orca plugin shot --scenario` needs that, so do not use it).
- **Fix rounds:** answer every finding of the review by its ID in your report: fixed (commit, test) or disputed (evidence). New ideas go under what is left.
- **Before you submit:** commit, then run every `commands.verify` entry (one at a time when `commands.serial` is true) and put each result in the report. `implemented` means every ticket criterion has a test or evidence and verify is green; otherwise submit the verdict that is true, with the cause and what you tried.
- Merge, deploy and shared-branch history belong to the PO; your work ends at commits on the Task's branch.
