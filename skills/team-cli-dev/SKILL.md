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

`bin/team` runs `bin/team.mjs`, the committed esbuild bundle of `cli/`: after a source change run `pnpm --dir cli bundle` (`pnpm test` does) and commit the bundle with it.

Rules: `commands/` imports modules, modules never import `commands/`. A module imports another only if it is `state/`, `orca/` or `config/`. Every rule has a test with a refused case. `bin/tests/*.test.sh` stay green; change one only where the ticket changes behavior.
