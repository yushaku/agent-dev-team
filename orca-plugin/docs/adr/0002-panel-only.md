# The Orca panel is the only dashboard; the plugin opens no port

Status: accepted (PO, 2026-12-01, panel-only decisions 1 to 11).

The dashboard existed twice: a browser web UI on 127.0.0.1:4747 and the Orca plugin panel. The PO uses only the panel. The listener, the static file server, the web shell, the Runs tab and its Git defect backend cost tests, port conflicts and upkeep.

## Decision

- The Orca panel is the only dashboard (Overview, Tasks, Agents tools, CLI tools). The plugin worker opens no TCP port: no web UI, no `/health`, no `/api/*` over HTTP, no `TEAM_DASHBOARD_PORT` or `AGENT_DASHBOARD_WEB`.
- The panel reaches the data through the worker's request channel (`tasks.open`, `tasks.chunk`, `team.skill`, `cli.tools`). The worker calls the dashboard API in process.
- The Orchestrator's close report, formerly `curl /api/agent/run`, is `node orca-plugin/ledger/run-report.ts <run-id>`, which reads the ledger read-only without the ingest lock.
- The launchd fallback host (`ledger/daemon.ts`) is unchanged: it only ingests.

## Consequences

- Nothing can conflict with the plugin on a port, and there is no Host-header or static-file surface to guard.
- There is no `curl /health`: the panel's status bar and the host's log show whether the ledger runs.
- Anything that needs the dashboard's data outside Orca has to read the ledger (as `run-report.ts` does).
