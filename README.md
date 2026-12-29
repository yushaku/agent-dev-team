# Yu Agent Team

A process for a team of coding agents working a software project inside the Orca app.

- A human Product Owner approves at fixed gates: spec and tickets (Gate 1), delivery (Gate 2).
- An Orchestrator, any coding agent, plans with the PO using Matt Pocock's skills and runs Builders, Reviewers and a Support Engineer as Orca workers. Every mechanical step goes through the `team` CLI.
- Per-project settings live in `.team/config.yaml` (local, never committed).

## Install

1. Tools: Orca, GitHub CLI, jq, Node, pnpm.

```sh
brew install --cask orca
brew install gh jq node pnpm
gh auth login
```

Open Orca once and turn on its CLI, then check: `orca --version`.

2. Clone to `~/.agents/teams` (elsewhere: `export AGENT_TEAM_HOME=/path/to/clone`).

```sh
git clone https://github.com/yushaku/agent-dev-team.git ~/.agents/teams
```

3. Install the skills in `skills-lock.json`, link this repo's skills for Claude Code (`~/.claude/skills`) and Codex (`~/.agents/skills`), and put `team` on PATH (`~/.local/bin/team`). Rerun after a pull or after adding a skill.

```sh
~/.agents/teams/bin/setup            # --check only checks
```

It ends with `setup: ok`, or one `missing:` line per skill or CLI not in place. Keep the `team` link where it is: worker Task specs name the CLI by that absolute path.

Downloaded skills are never edited in place. Add one by running `npx skills add <repo> -s <name> -a claude-code -y` in a scratch git dir and copying its `skills-lock.json` entry here.

## Quickstart

1. Open the project repo in Orca and start Claude Code or Codex there.
2. `/init-team`: reads the repo, asks a few questions, writes `.team/config.yaml`.
3. `/project-health`: designs one verify gate for `commands.verify` and CI.
4. `/orchestrator <job>`, for example `/orchestrator add CSV export to the reports page`.

## Roles

- **Workers** (dispatched by the Orchestrator, one session and Orca Task each; they end with `team submit`): `team-builder`, `team-reviewer`, `team-support-engineer`. Role ids `builder`, `reviewer`, `support-engineer` name Tasks, `models.roles` and dashboard rows.
- **Commands the PO starts:** `/orchestrator`, `/researcher`, `/solution-architect`, `/init-team`, `/project-health`, `/qc [scope]` (`team dispatch qc` tracks it when the config defines a `qc` role).
- **Solution research:** read-only subagents (`skills/researcher/references/solution-research.md`), not a role.

## Layout

- `packages/`: the pnpm workspace (one lockfile and one tool version per name, `catalog:` in `pnpm-workspace.yaml`). `pnpm install` at the root installs every package; `pnpm check` runs every package's checks.
  - `packages/cli/`: source of the `team` CLI; `bin/team` runs its committed bundle `bin/team.mjs`. Start at `packages/cli/README.md`.
- `skills/`: this team's skills. `skills/orchestrator/SKILL.md` is the Orchestrator's flow; `skills/init-team/references/` holds the config schema and presets; `skills/qc/kit/` pins the `/qc` area skills.
  - `packages/orca-plugin/`: the Orca plugin `local.team-dashboard` (history ledger, dashboard panel, Run reports). See `packages/orca-plugin/README.md`.
  - `packages/orca-plugin-2/`: the Orca plugin `local.team-telemetry` (Runs from the telemetry store), which will replace it. See `packages/orca-plugin-2/README.md`.
- `bin/setup` (skills, `team` on PATH, git hooks).
- `templates/`: files copied into projects.

## Metrics

The dashboard computes tokens and fix rounds per Orca Run and per session; compare Runs before changing the process. Whoever runs Gate 2 records each problem that sent work back as `- Gate 2 finding: <what>` in `.team/<feature>/decisions.md`, or `- Gate 2: no findings`; the retro reads them.
