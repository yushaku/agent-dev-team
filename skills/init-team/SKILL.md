---
name: init-team
description: "Use when the user runs /init-team or a repo has no .team/config.yaml. Reads the repo, interviews the PO one question at a time, writes the config."
---

# Init team config

Create or update `.team/config.yaml` in the main checkout. Keys and defaults: `references/config-schema.md`; presets: `references/platforms.md`, `references/models.md`.

1. **Derive from the repo** what it can answer (base branch, verify commands, `.env` files to link, repo skills, platform). Make sure `.team` is git-ignored via `.git/info/exclude`. Repo rules in `AGENTS.md`/`CLAUDE.md` win.
2. **Ask the PO** only the rest, with `grilling` (Matt skill): one question at a time, recommended option first. Matt paths `matt.tracker`, `matt.glossary`, `matt.adr` go as one question with the schema defaults; this question replaces `setup-matt-pocock-skills`.
3. **Models:** `team agents` lists what each Orca agent offers; propose a catalog (Builder `work`, Reviewer `top`, which must be a tier above the Builder; any agent; a fallback per tier) and let the PO pick.
4. **Write** every key, show a diff for an existing config, then `team agents --check` and fix errors with the PO. The config stays local (uncommitted). Suggest `/project-health` for verify gaps.
