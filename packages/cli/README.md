# team CLI

`bin/team` runs `bin/team.mjs`, the esbuild bundle of `main.ts` (`pnpm --dir packages/cli bundle`). `pnpm --dir packages/cli check` runs every check. The design and its reasons: `docs/`.

## Layers

| Layer | Holds | Imports |
|---|---|---|
| `domain/` | events, `fold` → `RunState`, policies, `Decision`, next list | nothing |
| `usecases/` | one file per command: `UseCase` (pure `decide`) or a query | `domain` |
| `ports/` | interfaces for Orca, git, event store, config, hooks, telemetry | `domain` |
| `adapters/` | the real ports: SQLite, CLIs, scripts; `env.ts` is the only reader of `process.env` | `ports`, `domain` |
| `shell/` | argv (`app.ts`), context, `pipeline.ts`, executor | `usecases`, `ports`, `domain` |
| `main.ts` | composition root: picks the adapters | all |

`eslint.config.mjs` enforces the table, and keeps `domain` and `usecases` free of `node:*` and `process`. A use case never imports another use case.

`packages/orca-plugin-2` imports `domain/` through the package's `exports`: after changing what it imports, `pnpm --dir packages/orca-plugin-2 bundle`.

## Rules the design rests on

- **One owner per fact.** Orca owns Runs, Tasks and Dispatches: read them through `ports/orca.ts` on every call, store no copy. `team` owns gates, PO answers, ticket↔Task, verdicts and overrides as events.
- **The CLI decides only on events, never on Markdown.** What a command needs (verdict, commit, report path, ticket list) arrives through flags and is recorded; specs, tickets and report bodies stay `.md` for people and agents to read. `docs/data.md` has the split and every event type.
- **Events are append-only** (SQLite triggers refuse UPDATE and DELETE). A new required field or a changed meaning bumps `v` and adds an upcaster in `domain/upcast.ts`; a new optional field does not, and every reader handles its absence. Old rows stay readable forever. The `event` table is the contract a rewrite keeps.
- **The store lives in the main checkout** (`<main checkout>/.team/team.db`, the main checkout being the parent of `git rev-parse --git-common-dir`): every worktree reaches it, git excludes `.team/`, and a sandboxed worker can be given that folder, where it may not write inside `.git/`.
- **One store outside the project:** the team repo's (`$AGENT_TEAM_HOME`), for the inbox (`shell/inbox-store.ts`). Its events belong to no Run; new ones run the team repo's hooks.
- **No session state.** `shell/context.ts` works out worktree and feature on every call, the feature from the recorded Runs and never from the branch name; the Run comes from the feature's `run.started` event. Every Orca call passes `--run` and never `run-use`. What Orca does and returns: `docs/orca-contract.md`; rerun its spike before changing `adapters/orca-cli.ts`.
- **The feature branch moves without a checkout.** A recording command merges due tickets after its own append (`shell/integrate.ts`); the failure of a merge never undoes the command, and `team next` lists what is left.
- **No open Run, no write.** Before the policies, `runCommand` refuses a feature without `run.started` (only a use case with `startsRun`, `init`, goes on) and a closed one (only `takesClosedRun`: `retro add`, `tracker done`, `tracker link`). The append transaction checks `run.closed` again: a Run closed while effects ran records nothing and names what they made in Orca.
- **Policy, not refusal.** Order and choice rules are `Policy` with `warn`; `deny` only where going on corrupts the Run or a worktree (also one started without its blockers' work), or passes the agent limit the project set, and `--override <id> --because` records `policy.overridden`. A project sets severities in `.team/config.yaml` (`policies:`).
- **Repeats are stopped by events.** Orca creates a new Run or Task on every call, so `decide` must see from the events that a step is done; Git effects reuse what exists. An effect's `key` names what it made for later effects and for the event.
- **`after` effects may repeat, hooks may not.** A plan's `after` effects (a worker's `worker_done`) run once the events are committed, and again on a rerun that finds them recorded; a failing one exits 1 and asks for that rerun. Hooks run before them, once per recorded event.
- **No lock while effects run.** The store is locked only for the append, so a worker's `team submit` never waits on a dispatch. When another call recorded the step meanwhile (`idem_key`), the command says so, names what it made for nothing, and exits 0.
- **Integrations are hooks** on events (`hooks:` in config): PR drafts and `.team/scripts/*` run after the commit, from the main checkout; a failing hook is reported, never undoes the command. A tracker reached only through the agent's MCP session is no hook: `team` derives its writes from the events (`domain/tracker.ts`) and the Orchestrator makes them.
- **Telemetry observes only.** No decision reads it, and a failing write changes neither output nor exit code. One command is one trace in the machine's store (`../telemetry/README.md`); `TEAM_TELEMETRY=off` keeps nothing. Each event stores the trace id. Events are the exception to the one batch per command: a command letting go of a store exports those telemetry lacks (`shell/instrument.ts`). What `team` says on stderr goes through `complain` / `refused` (`shell/observe.ts`), which log it; calls out of the process get their span from `shell/instrument.ts`.

## Adding a command

1. `usecases/<cmd>.ts`: input type, its policies, `decide` returning `plan(events, { effects, after, notes, next })` or `refuse(message, fix)`. `usecases/gate-open.ts` is the reference. A fix writes its `team` commands without `--feature`: the shell adds it when the bare command would pick another Run (`domain/fix.ts`; a new command that takes `--feature` goes in its list).
2. A new event type: add it to `EventType`, to `fold` in `domain/state.ts` and to the type table in `docs/data.md`, with its `idemKey` when recording it twice must not repeat it.
3. A new effect: add it to `Effect` (or `AfterEffect`) in `domain/plan.ts` and to `shell/executor.ts`, with the port method it needs.
4. Flags and help in `shell/app.ts`; the command runs through `runCommand` (or `runQuery` for a read).
