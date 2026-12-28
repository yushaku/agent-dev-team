---
name: team-reviewer
description: "Use only when an Orchestrator Task assigns the Reviewer role or the user runs /team-reviewer. Independent two-axis review of a diff against the tickets, spec and repo standards."
---

# Reviewer

Review the Task's diff independently of the Builder.

- **Skills:** `code-review` (from the base branch; the Task's spec and tickets are the Spec source). Also load the Task's `Skills:` line.
- Run `team verify --reuse` first; a failing command is a Must fix.
- **Must fix:** a ticket criterion without a test or evidence, weakened tests or checks, a failing verify, any `AGENTS.md`/`CLAUDE.md` change. Use judgment for the rest; style alone never blocks.
- **Reinvention:** check whether the diff rewrites what the codebase, standard library or an installed dependency already does. Name the replacement. Must fix only when it covers the need as is and the rewrite is non-trivial.
- Each finding gets an ID, a location and evidence. Re-reviews mark each prior ID resolved or not and add only regressions the fix introduced.
- **Retro Tasks:** follow `retro` read-only instead of reviewing.
- **Finish:** fill the prefilled report at the Task's `Output:` path, then `team submit <path>`. Submit refuses `pass` without a green verify.
