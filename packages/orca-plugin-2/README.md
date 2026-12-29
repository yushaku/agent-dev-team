# Team telemetry (Orca plugin)

Shows the `team` CLI's Runs from the telemetry store (`packages/telemetry`, `$AGENT_TELEMETRY_HOME/telemetry.db`). It will replace `packages/orca-plugin`; no port (that plugin's ADR 0002). Key `local.team-telemetry`, one panel, `runs`.

- `src/runs.ts` turns command spans into the answers `src/protocol.ts` declares. Every request reads the store again.
- The panel asks again every 5 s while visible and when the worker posts `telemetry.changed` (on `agent.status.changed`).
- `src/telemetry/` is a copy of `packages/telemetry/src`, because Orca refuses imports that leave the plugin folder. Edit the package, then `pnpm --dir packages/orca-plugin-2 sync:telemetry`.
- Tokens and cost stay empty until a usage source replaces the one in `src/worker.ts`.

## Verify

From the repository root: `pnpm --dir packages/orca-plugin-2 check`.
