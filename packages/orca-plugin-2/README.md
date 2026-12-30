# Team telemetry (Orca plugin)

Shows the `team` CLI's Runs from the telemetry store (`packages/telemetry`, `$AGENT_TELEMETRY_HOME/telemetry.db`). It will replace `packages/orca-plugin`; no port (that plugin's ADR 0002). Key `local.team-telemetry`, one panel, `runs`.

- `src/runs.ts` builds the answers `src/protocol.ts` declares, from the telemetry store alone: Run facts are the exported event records folded by the CLI's domain, their project attribute says which projects there are, and spans add each dispatch's agent and model. It reads no file of a project checkout: which roles review comes with the records (`packages/telemetry/README.md`). The list reads events only, a Run's detail spans too. Every request reads again; a project whose records fail to decode or fold is named in the list and does not hide the others.
- The panel (`src/panel.tsx`, `src/charts.tsx`) shows one Run: the newest, or the one picked. Orca's components draw no SVG, so every chart is `Box`es with percentage widths.
- `orca plugin shot packages/orca-plugin-2 --scenario recorded` pictures the charts over `src/fixtures.ts` (Orca's window hidden or minimized).
- The panel asks again every 5 s while visible and when the worker posts `telemetry.changed` (on `agent.status.changed`).
- The manifest runs `dist/worker.js`, committed, because an installed plugin has no `node_modules`. After changing `src/`, `packages/telemetry` or what is imported from `packages/cli`: `pnpm --dir packages/orca-plugin-2 bundle`.
- Tokens and cost: usage is not collected yet, and the panel says so.

## Verify

From the repository root: `pnpm --dir packages/orca-plugin-2 check`.
