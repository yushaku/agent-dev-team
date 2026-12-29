# telemetry

The SQLite store the `team` CLI writes and the Orca plugin reads, one file per machine: `$AGENT_TELEMETRY_HOME/telemetry.db`, default `~/.agents/telemetry/telemetry.db` (`telemetryDbPath(env)`).

- `appendTelemetry(path, batch)` writes a whole batch or nothing and returns the error: telemetry never fails a command.
- `readSpans`, `readLogs`, `readMetricPoints` take a time range and the team facts; they throw on a database they cannot read.
- `sessionUsage(ledgerHome, { agent, sessionId, fromNs?, toNs? })` is a session's tokens and cost (subagents included) from the agent history ledger (`ledgerHomePath(env)`); undefined is unknown. Pass the dispatch's window when one session served several. It reads what the dashboard's query worker has projected, so it is unknown or stale while none runs. The ledger does not say how long a Claude cache write lives, so the cost of usage with one is unknown.
- `priceOf(model)` is the price table (`src/prices.ts`); undefined is unknown, never zero. It takes a bare id, a listed dated snapshot, or `anthropic/`, `openai/`, `openai-codex/` in front of that vendor's id.

Times are `bigint` nanoseconds since the Unix epoch (`BigInt(Date.now()) * 1_000_000n`); they are not JSON-serializable.

## Schema

`PRAGMA user_version` is the number of entries applied from `MIGRATIONS` (`src/schema.ts`). Change the schema by appending one; never edit a released one.

| Table | Columns |
|---|---|
| `resources` | `id`, `attributes` JSON |
| `spans` | `trace_id`, `span_id` (together the key), `parent_span_id`, `resource_id`, `name`, `kind`, `start_ns`, `end_ns`, `status` unset/ok/error, `status_message`, `attributes` JSON, `links` JSON `[{traceId, spanId, attributes?}]` |
| `span_events` | `trace_id`, `span_id`, `time_ns`, `name`, `attributes` JSON |
| `logs` | `time_ns`, `severity` trace/debug/info/warn/error/fatal, `body`, `attributes` JSON, `trace_id`, `span_id`, `resource_id` |
| `metric_points` | `name`, `kind` counter/gauge/histogram, `time_ns`, `value` (a counter's increment, a gauge's value, one histogram observation), `attributes` JSON, `resource_id` |

A span is written once, when it has ended. The same `trace_id` and `span_id` again is an error.

## Attribute names

Resource: `service.name` (`team-cli`) and, when the command found its project, `team.project`. `service.version` is absent: `team-cli` has no release version.

On every span, log and metric point, each one that is known. Reads can filter on the first four. The plugin needs `team.project`, on the record or its resource, and finds a dispatch's spans by trace, link or `team.dispatch_id`.

| Attribute | Type | Value |
|---|---|---|
| `team.project` | string | absolute path of the main checkout |
| `team.feature` | string | |
| `team.run_id` | string | |
| `team.ticket` | string | as the ticket file is numbered, `"01"` |
| `team.role` | string | |
| `team.round` | int | |
| `team.attempt` | int | |
| `team.catalog` | string | model catalog entry |
| `team.agent` | string | |
| `team.model` | string | |
| `team.verdict` | string | |
| `team.policy_ids` | string[] | policies that warned, refused or were overridden |
| `team.refusal` | string | the refusal message |
| `team.warning` | string[] | the warning messages |
| `team.task_id` | string | Orca Task |
| `team.dispatch_id` | string | Orca Dispatch |
| `team.session_id` | string | the worker's provider session id, which joins usage from the plugin's ledger; on `team submit` |
| `team.fix` | string | on a log: how to get past the refusal, warning or error |
| `team.command` | string | on `team.command.duration_ms`: the command, e.g. `gate open` |

Span name: `team <command>`, the root of the command's trace; its children are `orca <method>`, `git <method>`, `store append` and `hook <method>`, with the same facts. The root's span id is the last 16 hex digits of the trace id, so a `team submit` span links to its dispatch's from the trace id alone.

## Metrics

| Name | Kind | Counts |
|---|---|---|
| `team.dispatches` | counter | Tasks dispatched |
| `team.attempts` | counter | dispatches that retry (`team.attempt` > 1) |
| `team.fix_rounds` | counter | the builder's first dispatch of a round after the first |
| `team.reports` | counter | reports, by `team.verdict` |
| `team.refusals` | counter | refusals, by policy or command |
| `team.overrides` | counter | overridden policies |
| `team.command.duration_ms` | histogram | one per command |
