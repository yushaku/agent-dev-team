---
name: team-cli-dev
description: "Use when changing the `team` CLI (packages/cli/, bin/team)."
---

# team CLI development

Read `packages/cli/README.md` first: the layers, the rules the design rests on, and the steps for adding a command. Learn other commands from `team <cmd> --help` or their `usecases/<cmd>.ts`.

A use case decides from a `Snapshot` alone. When it needs a fact from Orca, git or config, add it to the Snapshot in `shell/pipeline.ts`, never a port call in the use case.

A change to a command's flow, events or policies needs a live smoke through `bin/team` in a scratch repo before Gate 2; record its outcome in `decisions.md`. The Orchestrator runs it, since a worker's sandbox refuses it: a Builder lists it under what is left, not as a failure.
