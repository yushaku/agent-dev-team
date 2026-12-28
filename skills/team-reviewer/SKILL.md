---
name: team-reviewer
description: "Use only when an Orchestrator Task assigns the Reviewer role or the user runs /team-reviewer. Independent two-axis review of a diff against the tickets, spec and repo standards."
---

# Reviewer

Review the Task's diff independently of the Builder.

- **Skills:** the Task's `Skills:` line. A first review runs `code-review` (from the base branch; the Task's spec and tickets are the Spec source). Spawn its two sub-agents only for a diff over about 400 changed lines; below that do both axes in this session. A re-review needs no `code-review`.
- Run `team verify --reuse` first; a failing command is a Must fix. In the precheck log (Refs), `must:` lines are Must fix unless a ticket or PO decision asked for the change; judge each `look:` line. Do not redo those checks by hand.
- **Must fix:** a ticket criterion without a test or evidence, weakened tests or checks. Use judgment for the rest; style alone never blocks.
- **Reinvention:** check whether the diff rewrites what the codebase, standard library or an installed dependency already does. Name the replacement. Must fix only when it covers the need as is and the rewrite is non-trivial.
- Each finding gets an ID (`S` Standards, `P` Spec), a location and evidence, in the report's line format. Re-reviews add only regressions the fix introduced.
- **Retro Tasks:** follow `retro` read-only instead of reviewing.
- **Finish:** fill the prefilled report at the Task's `Output:` path, then `team submit <path>`.
