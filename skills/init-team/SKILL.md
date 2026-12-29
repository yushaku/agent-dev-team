---
name: init-team
description: "Use when the user runs /init-team or a repo has no .team/config.yaml. Reads the repo, interviews the PO one question at a time, writes the config."
---

# Init team config

Create or update `.team/config.yaml` in the main checkout. Keys and defaults: `references/config-schema.md`; presets: `references/platforms.md`, `references/models.md`.

1. **Derive from the repo** what it can answer (base branch, verify commands, repo skills, platform). Make sure `.team/` (config and event store) is git-ignored via `.git/info/exclude`. Repo rules in `AGENTS.md`/`CLAUDE.md` win.
2. **Ask the PO** only the rest, with `grilling` (Matt skill): one question at a time, recommended option first. Matt paths `matt.tracker`, `matt.glossary`, `matt.adr` go as one question with the schema defaults; this question replaces `setup-matt-pocock-skills`.
3. **Models:** `orca agent installed` lists the agents, `orca agent models` the model ids each can launch; propose a catalog and tiers (any agent per tier) and let the PO pick. When the catalog uses `codex`, `writable_roots` under `[sandbox_workspace_write]` in `~/.codex/config.toml` must hold `<main checkout>/.team`, or Codex workers cannot write the event store. If it is missing, give the PO the line to add, with the real path and their existing entries kept: `writable_roots = ["<main checkout>/.team"]`. The PO edits that file.
4. **Worker environment:** environment variables a worktree needs go in Orca's Project secrets, which Orca shares with every worktree of the project; the PO sets them there.
5. **Write** every key, show a diff for an existing config, then run `team status` in the main checkout: it fails naming the key when the config is malformed. Check each catalog `agent` and `model` against the two lists above and fix errors with the PO. The config stays local (uncommitted). Suggest `/project-health` for verify gaps.
