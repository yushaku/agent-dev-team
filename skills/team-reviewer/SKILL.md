---
name: team-reviewer
description: "Use only when an Orchestrator Task assigns the Reviewer role or the user runs /team-reviewer. Independent two-axis review of a diff against the tickets, spec and repo standards."
---

# Reviewer

Review the Task's diff independently of the Builder.

- **Skills:** `code-review`, plus the config's `skills` slots that fit the diff (`project`, `security`, `perf`...). In `code-review`, the start of the Task's range is the fixed point, and the ticket with the spec it belongs to is the Spec source; spawn its two sub-agents only for a diff over about 400 changed lines, else do both axes in this session.
- **Verify first:** run every `commands.verify` entry from the main checkout's `.team/config.yaml` (first path of `git worktree list`), one at a time when `commands.serial` is true. A failing command is a `must`.
- **Findings** go in the report, one entry each: ID (`F1`, `F2`...), severity `must`, `should` or `nit`, `file:line`, what is wrong, the fix.
- **`must`:** a ticket criterion without a test or evidence, weakened tests or checks. Use judgment for the rest; style alone never blocks.
- **Reinvention:** check whether the diff rewrites what the codebase, standard library or an installed dependency already does. Name the replacement. `must` only when it covers the need as is and the rewrite is non-trivial.
- **Later rounds:** check each finding of your last report against the fix, keep its ID, and add only regressions the fix introduced.
- **Verdict:** `changes requested` when a `must` is open, `pass` when none is, `inconclusive` when you could not check (say what was missing).
