# Agents are Agent Adapters in an explicit registry, emitting named Spans

Status: accepted (PO approved at Gate 1, 2026-12-01).

Per-agent behaviour used to be spread as if/else across sources, capture, replay, parsing, metadata and the frontend colour map. Each Agent is now one Agent Adapter listed in an explicit Adapter Registry; it selects a shared Capture Strategy and emits Sessions of named Spans and Tool Events, so adding or removing an Agent touches only its adapter and one registry line.

## Considered Options

- Directory auto-discovery of adapters: rejected; the ledger runs TypeScript directly on Node 24 and 26 and an explicit import keeps the set type-checked and visible.
- Keeping the positional `Call` tuple: rejected; named Span fields cost one projection rebuild from the archive, which stays byte-compatible.

## Consequences

- Removing an adapter leaves its raw archive intact; projection skips that Source Kind, as it already does for Copilot.
- Colours for legacy Agents move from the frontend into their adapters and reach the dashboard through the snapshot.
