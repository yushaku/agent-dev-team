# Team telemetry (Orca plugin)

Shows the `team` CLI's Runs from the telemetry store (`packages/telemetry`, `$AGENT_TELEMETRY_HOME/telemetry.db`). It will replace `packages/orca-plugin`; no port (that plugin's ADR 0002). Key `local.team-telemetry`, one panel, `runs`.

- `src/runs.ts` builds the answers `src/protocol.ts` declares. Run facts are each project's events (`<project>/.team/team.db`, read-only) folded by the CLI's domain; the telemetry store says which projects there are and adds each dispatch's agent, model and session. Every request reads both again; a project that cannot be read is named in the list and does not hide the others.
- The panel (`src/panel.tsx`, `src/charts.tsx`) shows one Run: the newest, or the one picked. Orca's components draw no SVG, so every chart is `Box`es with percentage widths.
- `orca plugin shot packages/orca-plugin-2 --scenario recorded` pictures the charts over `src/fixtures.ts` (Orca's window hidden or minimized).
- The panel asks again every 5 s while visible and when the worker posts `telemetry.changed` (on `agent.status.changed`).
- The manifest runs `dist/worker.js`, committed, because an installed plugin has no `node_modules`. After changing `src/`, `packages/telemetry` or what is imported from `packages/cli`: `pnpm --dir packages/orca-plugin-2 bundle`.
- Tokens and cost are what each dispatch's session spent, from dispatch to report (or Run close, or the session's next dispatch), in the agent ledger (`$AGENT_LEDGER_HOME`, default `~/.agents/ledger`), which `packages/orca-plugin` keeps current. A dispatch has a session only once its worker ran `team submit`; without one, or without the ledger, they are unknown.

## Verify

From the repository root: `pnpm --dir packages/orca-plugin-2 check`.
