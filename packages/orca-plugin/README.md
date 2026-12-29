# Team dashboard (Orca plugin)

The plugin is the single home of the team dashboard: the agent history ledger and the Orca sidebar panel. Its worker keeps the ledger up to date and answers the panel while Orca runs. It opens no port (ADR 0002): the panel is the only dashboard.

Open the panel: `orca plugin open local.team-dashboard --panel tasks`. It has four tabs, Overview, Tasks, Agents tools (skills used, Gortex vs rg/grep/find by agent, role and worktree, RTK by command) and CLI tools (the CLI tools found on this machine), and remembers the last tab. The Orchestrator's close report is `node packages/orca-plugin/ledger/run-report.ts <run-id>` (see `ledger/README.md`).

## Layout

| Path | What it is |
| --- | --- |
| `orca-plugin.json` | Manifest: a trusted worker (`src/worker.ts`), one HTML panel, `tasks` (`dashboard-web/index.html`) |
| `ledger/` | The ledger: ingest of agent histories into SQLite, projections, the in-process dashboard API (`api.ts`), the Run report command (`run-report.ts`). Own README: `ledger/README.md`. Also the launchd fallback entry `ledger/daemon.ts` and `ledger/agent-ledger.plist` |
| `dashboard-web/` | The panel's page: `index.html` plus `js/`, `css/`, `vendor/`. Orca loads it through the manifest; `js/main.js` loads `js/orca-panel.js` (data from the worker, the tab bar, status bar, the skill sheet; `js/orca-source.js` is its fetch shim, `js/panel-tabs.js` the tab list). `css/orca-panel.css` styles the panel (scoped to `html.orca` and Orca's `html.light`) |
| `src/` | The worker: `ledger-host.ts` (ingest and the in-process API), `worker.ts` (the panel's `tasks.open`/`tasks.chunk`/`team.skill`/`cli.tools`), `trim.ts`, `protocol.ts` |
| `tests/` | Frontend tests (`frontend.impl.mjs` under a wrapper) and the panel's fetch shim tests |

Nothing is generated and nothing is copied: `src/ledger-host.ts` imports `../ledger/*.ts` inside this folder, so the folder works from a copy outside the repository (`git archive HEAD packages/orca-plugin`). The team root (`AGENT_TEAM_HOME`, the checkout containing `skills/`) is the only thing read from outside: it defaults to `~/.agents/teams`.

## Ledger host (`src/ledger-host.ts`)

- Ingest into `~/.agents/ledger` (or `AGENT_LEDGER_HOME`) at once and every 60 s, plus a debounced pass on `agent.status.changed` and `workspace.created/removed`.
- The dashboard API runs in process, in its own worker thread, and answers the panel's requests (`/api/data`, `/api/team/skill`, `/api/cli-tools` as function calls). No TCP port is opened and nothing serves files: the host's status (`hostStatus()`) and the panel's status bar show whether the ledger runs.
- Shutdown order: the API's worker, then ingest; every step is attempted even if one fails. A failed start rolls back whatever it had started. Activation and shutdown run one after another on one chain.
- The Tasks panel reads the snapshot from the in-process API (`dashboardData`, no network hop). `src/trim.ts` cuts it to what the panel views read (message bodies to 600 characters, repo names kept for the filter). A 30-day snapshot is over 1 MiB, so the worker holds it as numbered chunks (`tasks.open`, then `tasks.chunk` per piece, each reply under 900 KB; ids are unique per worker lifetime, so a restart answers `expired` and the panel reopens the range it asked for).

Environment: `AGENT_TEAM_HOME` defaults to `~/.agents/teams`. Tests set `TEAM_DASHBOARD_NO_LEDGER=1` so they never ingest. A failed startup is logged as `ledger host failed to start: <error>` (nothing is left running); a pass that fails is logged as `ledger pass (<reason>) <ms> ms, <n> errors: <first error>`; an API that cannot be imported or started is logged as `dashboard API not started: <error>` and leaves ingest running. Without the API, the panel's status bar shows `Dashboard API chưa sẵn sàng (<why>). Bấm Thử lại sau ít giây.`

## Verify (the only place these commands are written down)

Run from the repository root. Node 24 or 26 (`node:sqlite`, type stripping) and pnpm 11.9.0; Orca's own Node is 24.

```sh
pnpm install --frozen-lockfile                                    # once, at the repository root: dev tools of every package
pnpm --dir packages/orca-plugin lint                                       # type-aware ESLint, fails on any warning
pnpm --dir packages/orca-plugin format:check                               # Prettier check mode
pnpm --dir packages/orca-plugin typecheck                                  # writes the ignored .orca/types, then strict tsc over src/ and ledger/
orca plugin test packages/orca-plugin                                        # every *.test.* (ledger, frontend, src), under Orca's runner
orca plugin check packages/orca-plugin && orca plugin validate packages/orca-plugin
node --test --test-timeout=120000 packages/orca-plugin/ledger/tests/*.test.ts  # the ledger alone: ingest, projections, API, golden files; each test gets a deadline
node --experimental-vm-modules --test --test-timeout=120000 packages/orca-plugin/tests/frontend.impl.mjs   # the panel's render code alone
```

Always run tests under a deadline. `--test-timeout` fails a stuck test but does not end a hung process. macOS has no `timeout`, and `perl -e 'alarm 900; exec @ARGV' <cmd>` bounds only the command it execs (the test runner): a test file the runner spawned can outlive it. To bound the command and everything left in its process group, run it in its own group and kill the group: `perl -e 'setpgrp(0,0); $SIG{ALRM}=sub{kill "KILL",-$$}; alarm 900; system @ARGV; exit($? & 127 ? 128 + ($? & 127) : $? >> 8)' <cmd>` (exit 137 on timeout, 128 plus the signal if the command dies by a signal, the command's own code otherwise). This is one process group: a descendant that starts its own group (a `detached` spawn) is not reached, so a test that spawns such a child must kill that group itself, as the teardown fixture test does with its own detached group. Host fixtures register their shutdown with `defer()` (`ledger/tests/teardown.ts`) right after acquiring an ingest runner or worker, so a failing assertion still releases them and the process exits; `teardown-child.ts` proves it by starting a real host, checking it is live, then failing.

To fix formatting: `pnpm --dir packages/orca-plugin format`. The dashboard's plain JS (`dashboard-web/`) is linted but not typechecked.

Quality gates follow the local note “ESLint plugins chặn code rác từ AI agents”. Run each gate from the repository root:

```sh
pnpm --dir packages/orca-plugin check:loosening   # rejects bypass markers, focused/skipped/placeholder tests and alternate lint configs
pnpm --dir packages/orca-plugin check:unused      # Knip: unused files, exports and dependencies
pnpm --dir packages/orca-plugin check:duplicates  # jscpd: no clones of at least 10 lines and 80 tokens
pnpm --dir packages/orca-plugin test:quality      # regression tests for the quality gates
pnpm --dir packages/orca-plugin check             # all gates; stops at the first failure
```

ESLint uses `strictTypeChecked`, unused-imports, selected SonarJS and Unicorn rules, import-x and Boundaries. It rejects inline rule overrides and TypeScript suppression comments. `process.env` reads belong in `ledger/config.ts`; existing reads elsewhere are violations to migrate. Function limits are 20 cyclomatic complexity, 25 cognitive complexity and 150 nonblank, noncomment lines. Panel modules can import panel modules; workers can import workers and ledger modules; ledger modules can import ledger modules. Tests can import all three runtime groups. Generated Orca modules are supplied by the host, not npm dependencies.

The existing code has violations under these gates. Keep the gates failing until a separate cleanup task fixes them; there is no suppression baseline. `lint:fix` applies available ESLint fixes. Frozen fixtures, golden data, generated typings and third-party vendor files are excluded from owned-source checks.

The gates run locally through pnpm and the team verify commands. GitHub CI is not configured for this plugin.


`ledger/tests/golden/` holds Python's output for the fixtures, frozen from the retired Python dashboard (see `ledger/tests/golden.ts`); the test team in `ledger/tests/fixtures/team` makes roles and skills the same everywhere. With Orca's Node: `ELECTRON_RUN_AS_NODE=1 "/Applications/Orca.app/Contents/Frameworks/Orca Helper.app/Contents/MacOS/Orca Helper" --test --test-timeout=120000 packages/orca-plugin/ledger/tests/*.test.ts`.

## Develop and run

```sh
orca plugin dev load ./orca-plugin                       # load (and reload) the live plugin; approval is asked once
orca plugin dev watch ./orca-plugin --check --shot ./orca-plugin/.orca/shots
```

An HTML panel counts as drawn when its page has loaded, so a shot shows the cached first paint, not the worker's answer. The page keeps the last snapshot in `localStorage` so the panel paints at once and refreshes after.

If Orca is not running, the panel is not available. The launchd fallback (`ledger/README.md`, "Install as a macOS LaunchAgent") only ingests.
