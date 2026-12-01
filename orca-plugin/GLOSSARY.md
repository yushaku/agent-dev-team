# Agent Ledger

The ledger archives raw transcripts of coding agents and projects them into usage for the team dashboard.

## Language

**Agent**:
A coding CLI whose transcripts the ledger reads, identified by its public id (e.g. `claude`, `command-code`).
_Avoid_: provider, tool

**Agent Adapter**:
The single module that holds everything specific to one Agent: where its transcripts live, how they are captured and how they become Sessions.
_Avoid_: parser, reader, plugin

**Adapter Registry**:
The explicit list of Agent Adapters the ledger knows; an Agent exists for the ledger only while it is registered.

**Capture Strategy**:
A shared way of archiving a raw source (append-only JSONL, whole JSON document, SQLite tables) that an Agent Adapter selects and parameterises.
_Avoid_: ingest mode

**Session**:
One conversation of one Agent, normalised: identity, location, prompts, Tool Events and Spans.

**Span**:
One unit of token usage in a Session with its time, model, effort and token buckets; its kind is a call, a whole-session aggregate or a residual.
_Avoid_: call, usage tuple, turn

**Tool Event**:
An Agent's native tool call translated into a shared kind (skill, search, command, read) so shared code can detect skills and Team markers.

**Source Kind**:
The archive key of a raw source; for an Agent it is fixed by its Adapter and may differ from the public id (`commandcode` vs `command-code`).
