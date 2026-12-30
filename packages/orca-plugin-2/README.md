# Team telemetry (Orca plugin)

Open **Monitor** under `local.team-telemetry`. The date field starts with the last seven calendar days, including today. Choose two dates to refresh token totals for that range. Hover over a tile to see its full title, exact token count and session count.

The monitor reads `$AGENT_LEDGER_HOME/ledger.sqlite` (default `~/.agents/ledger/ledger.sqlite`) using the same token accounting as the Team dashboard. Keep the ledger ingest running to receive new usage. Each project contains one tile per Run, plus one per folder with sessions outside a Run.

`web/monitor.js` connects the worker to the reusable date range and treemap components under `web/components/`. Orca loads the UI as ES modules.

The manifest runs `dist/worker.js`. Rebuild it with `pnpm --dir packages/orca-plugin-2 bundle` after changing worker source or bundled dependencies, including the ledger projection.

Run `pnpm --dir packages/orca-plugin-2 check` from the repository root. Capture the loaded HTML panel with `orca plugin shot local.team-telemetry --panel runs`.
