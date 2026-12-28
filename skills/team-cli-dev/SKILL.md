---
name: team-cli-dev
description: "Use when changing the `team` CLI (cli/, bin/team)."
---

# team CLI development

Read the module your ticket names and its `README.md`; learn other commands from `team <cmd> --help` or their `.spec.ts`, not their implementation.

| Path (under `cli/`) | Holds |
|---|---|
| `main.ts` | argv routing |
| `commands/` | Stricli app (`app.ts`); per command `<cmd>.spec.ts` (flags, help, refusals) and its implementation (lazy loaded; the spec's `loader` names the file) |
| `state/` | run.json store and lock, feature lookup, Task facts, reviewer rules |
| `report/` | report skeleton, verdict rules, generated Markdown |
| `checks/` | verify, precheck and PR preflight, with their logs |
| `records/` | finding records, written only through `team finding` |
| `orca/` | Orca CLI calls |
| `config/` | environment, `.team/config.yaml` reader, model routing, `Refusal` |
| `workspace/` | worktree links, Claude sandbox warning |
| `agents/` | agent and model probes and checks |
| `tests/` | `node:test` files, run by `pnpm --dir cli test` |

Every rule has a test with a refused case. `bin/tests/*.test.sh` stay green; change one only where the ticket changes behavior.

A change to a command's flow, state or refusals needs a live smoke before Gate 2. The Builder runs `bin/e2e-live` only to scaffold and check the printed steps; the Orchestrator runs the live smoke and records its outcome in `decisions.md`.
