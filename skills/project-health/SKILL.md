---
name: project-health
description: "Use when the user runs /project-health, after /init-team, or when a Reviewer reports a missing verify command. Audits a repo's mechanical checks against the checklist below and proposes the gaps to fill."
---

# Project health

A command: the PO runs it in the repo's main checkout. Read-only on code and config; writes only `.team/health.md`. Config changes need the PO's go; missing tooling becomes a Builder Task.

## Checklist

What `commands.verify` must or should run. Each item passes when a command does it, the command is in `commands.verify`, and CI runs it on the base branch.

**Must** (every repo with code):

| ID | Check | Passes when |
|---|---|---|
| M1 | Format | Formatter in check mode fails on any unformatted file. |
| M2 | Lint | Linter fails on any error. |
| M3 | Types | Typechecker in strict mode, for typed languages. |
| M4 | Tests | Unit tests run headless and exit non-zero on failure. |
| M5 | Build | Production build, the way CI builds it. |
| M6 | Secrets | Secret scan (gitleaks or equivalent) over changed files. Never switched off. |
| M7 | Loosening | Fails on a new `eslint-disable`, `ts-ignore`/`ts-nocheck`/`ts-expect-error`, focused or skipped test, `\|\| true` in scripts or CI, `--no-verify`, TLS verification off. Prefer linter rules (`@typescript-eslint/ban-ts-comment`, `eslint-comments/no-unlimited-disable`, test-plugin no-focused/no-disabled) over a script. Allowed exceptions live in one policy file naming file, marker and reason. |
| M8 | Parity | `commands.verify` covers every check CI runs; hooks run a fast subset of the same commands. |

**Should** (when the repo has the thing):

| ID | Check | Passes when |
|---|---|---|
| S1 | Dependency audit | Advisories at high or above fail. |
| S2 | Migrations | Migrations applied to an empty database build the schema the code expects. |
| S3 | Boot | The app starts and answers a health route, or its DI container composes. |
| S4 | Dead code | Unused files, exports and dependencies fail (knip or equivalent). |
| S5 | Spec IDs | Every `<capability> Rn|ACn` in a test name exists in `docs/product/<capability>.md` and is not on its `Retired:` line; only when `docs/product/` exists. |
| S6 | Coverage floor | Changed files meet a floor the PO set. |

Not adopted: a Sonar zero-issue gate and 100% coverage per file (cost against benefit, `research/starci-harness-gates.md`).

**Every command:** non-interactive, check mode (never writes files), non-zero exit on failure, at most 300 s on a dev machine. A slower one moves to CI only or to `e2e`, with the PO's go.

## Steps

1. Map each checklist item to `present`, `partial`, `missing` or `n/a` from `commands.verify`, CI and hook configs.
2. Run `commands.verify` on a fresh checkout of `branches.base`; a red base is the first finding.
3. Write `.team/health.md` (table, base run, proposals Must before Should) and ask the PO about the first proposal.

Read-only on code and config until the PO agrees; tooling to add becomes a Builder Task through `/orchestrator`. Never lower or remove a check.
