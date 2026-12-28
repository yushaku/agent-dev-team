---
name: project-health
description: "Use when the user runs /project-health, after /init-team, or when a Reviewer reports a missing verify command. Designs one automated verify gate, a script that fits the project, and proposes what is missing."
---

# Project health

Give the repo one verify gate: a committed script that decides pass or fail with no agent judgment. The PO runs this command in the main checkout.

## Principles

1. **One entry point.** One command runs every check, in the project's own idiom: a `package.json` script, `make verify`, a Gradle task, `scripts/verify.sh`. Extend the one the repo has before adding another.
2. **Same gate everywhere.** `commands.verify` holds that command and CI runs it on the base branch. Git hooks may run a fast subset of it.
3. **Fit the project.** Derive the checks from its stack, its existing tools and what has broken before. Leave out a check that has nothing to catch here. Add a new tool only when nothing installed does the job.
4. **Deterministic.** Non-interactive, check mode (never rewrites files), same result on a fresh checkout. Pin tool versions.
5. **Fails loudly.** Non-zero exit on any failure, naming the check that failed. A missing tool is a failure, not a skip.
6. **Fast.** Cheap checks first, at most 300 s on a dev machine. Slower ones move to CI only or `e2e`, with the PO's go.
7. **Only tightens.** Never lower or remove a check to get green. On a repo with old violations, block new ones and record the existing ones in a baseline. Exceptions live in one file with a reason each.

## What to consider

- **Nearly every repo with code:** format, lint, types, tests, production build, secret scan, and a check against loosening (new lint or type suppressions, focused or skipped tests, `|| true`, `--no-verify`).
- **When the repo has the thing:** migrations apply to an empty database; the app boots; dependency audit; dead code; coverage floor set by the PO; spec IDs in test names exist in `docs/product/`.

## Steps

1. Read the manifests, CI, hooks and `commands.verify`. List each check as `present`, `partial`, `missing` or `n/a` with the reason.
2. Run the current gate on a fresh checkout of `branches.base`. A red base is the first finding.
3. Write `.team/health.md`: the list, the base run, and the proposed gate (entry command, checks in order, what each catches). Ask the PO to approve it.
4. Once approved, the script and CI change become a Builder Task through `/orchestrator`. It is done when the gate passes on a clean base and fails on a planted violation of each check it adds. Then point `commands.verify` at the entry command, with the PO's go.

This session writes only `.team/health.md` and, at the end, `commands.verify`.
