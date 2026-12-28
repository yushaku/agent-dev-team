---
name: team-cli-dev
description: "Use when changing the `team` CLI (orca-plugin/team, bin/team, bin/team-legacy)."
---

# team CLI development

Read the module your ticket names and its `README.md`; learn other commands from `team <cmd> --help` or their `.spec.ts`, not their implementation.

| Path (under `orca-plugin/team/`) | Holds |
|---|---|
| `main.ts` | argv routing |
| `commands/` | Stricli app (`app.ts`); per command `<cmd>.spec.ts` (flags, help, refusals) and `<cmd>.impl.ts` (lazy loaded); `legacy.ts` for unported ones |
| `state/` | run.json store and lock, feature lookup, Task facts, reviewer rules |
| `report/` | report skeleton, verdict rules, generated Markdown |
| `records/` | finding records, written only through `team finding` |
| `orca/` | Orca CLI calls |
| `config/` | environment, `.team/config.yaml` reader, model routing, `Refusal` |
| `workspace/` | worktree links, Claude sandbox warning |
| `agents/` | agent and model probes and checks |
| `tests/` | `node:test` files, run by `orca plugin test orca-plugin` |

Unported commands live in `bin/team-legacy`; search it for `cmd_<name>`.

Rules: `commands/` imports modules, modules never import `commands/`. A module imports another only if it is `state/`, `orca/` or `config/`. Every rule has a test with a refused case. `bin/tests/*.test.sh` stay green; change one only where the ticket changes behavior.
