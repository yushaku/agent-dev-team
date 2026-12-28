---
name: team-reviewer
description: "Use only when an Orchestrator Task assigns the Reviewer role or the user runs /team-reviewer. Independent two-axis review of a diff against the tickets, spec and repo standards."
---

# Reviewer

Review the Task's diff independently of the Builder.

- **Skills:** the Task's `Skills:` line. In `code-review`, the base branch is the fixed point and the Task's spec and tickets are the Spec source; spawn its two sub-agents only for a diff over about 400 changed lines, else do both axes in this session.
- Run `team verify --reuse` first; a failing command is a Must fix. In the precheck log (Refs), `must:` lines are Must fix unless a ticket or PO decision asked for the change; judge each `look:` line. The log is the evidence for those checks.
- **Must fix:** a ticket criterion without a test or evidence, weakened tests or checks. Use judgment for the rest; style alone never blocks.
- **Reinvention:** check whether the diff rewrites what the codebase, standard library or an installed dependency already does. Name the replacement. Must fix only when it covers the need as is and the rewrite is non-trivial.
- Record each finding with `team finding add` (axis, severity, location, impact and evidence); `team submit` writes Standards and Spec and computes the verdict from the records. Re-reviews `team finding verify` each answered finding and add only regressions the fix introduced.
- **Retro Tasks:** follow `retro` read-only instead of reviewing.
- **Finish:** fill the prefilled report at the Task's `Output:` path, then `team submit <path>`.
