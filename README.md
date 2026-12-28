# Yu Agent Team

A process for a team of coding agents working a software project inside the Orca app. 

- A human Product Owner approves at fixed gates (spec and tickets, prototypes of new screens, delivery);
- An Orchestrator, which can be any coding agent, plans with the PO using `Matt Pocock's skills`, manage builder, reviewer and researcher to finish features. 
- Per-project specifics live in a project config `.team/config.yaml`.

## Install

Copy each block into a terminal.

1. Tools: Orca, GitHub CLI, jq, Node, pnpm.

```sh
brew install --cask orca
brew install gh jq node pnpm
gh auth login
```

Open Orca once and turn on its CLI, then check: `orca --version`.

2. Clone this repo to `~/.agents/teams` (the default team root).

```sh
git clone https://github.com/yushaku/agent-dev-team.git ~/.agents/teams
```

Cloned elsewhere: `export AGENT_TEAM_HOME=/path/to/clone` in your shell profile.

3. Install the skills listed in `skills-lock.json`, link the team's own skills (`init-team`, `orchestrator`, `team-*`, ...) for Claude Code (`~/.claude/skills`) and Codex (`~/.agents/skills`), put the `team` CLI on PATH (`~/.local/bin/team`) and check. Rerun it after a pull or after adding a skill.

```sh
~/.agents/teams/bin/setup            # --opencode also links the OpenCode slash commands; --check only checks
```

It ends with `setup: ok`, or one `missing:` line per skill or CLI not in place. Add `~/.local/bin` to PATH if it asks.

The skills call the CLI as `team ...`, and the dashboard links an Orchestrator session to its Run only from a literal `team` call. Workers need no PATH entry: each Task spec names the CLI by absolute path, the link itself, so keep the link where it is once Tasks run.

Every downloaded skill a worker skill or `skills/init-team/references/config-schema.md` names is listed in `skills-lock.json` and never edited in place; `bin/setup` installs each from its source as it is today and checks only that it is there. Add one by running `npx skills add <repo> -s <name> -a claude-code -y` in a scratch git dir and copying its `skills-lock.json` entry here. OpenCode hides user-invoked skills from its skill list, so `/qc` comes from `opencode/commands/` (TUI only; `opencode run` passes it as plain text).

## Quickstart

1. Open the project repo in Orca and start Claude Code or Codex in a terminal there.
2. Run `/init-team`: it reads the repo, asks a few questions one at a time and writes `.team/config.yaml` (local, never committed).
3. Run `/project-health`: it designs one automated verify gate (a script that fits the project) for `commands.verify` and CI, and proposes what is missing.
4. Run `/orchestrator <job>`, for example `/orchestrator add CSV export to the reports page`.

## Workers and commands

- **Workers** (`skills/team-*`, dispatched by the Orchestrator as their own session and Task; each loads its role skill and fills the report `team` prefills, then runs `team submit`):
  - `team-builder`: one ticket at a time: tests, implementation, related docs, delivery evidence; prototype Tasks.
  - `team-reviewer`: independent review with `code-review`.
  - `team-support-engineer`: read-only ticket and production investigation.
- **Planning** (the Orchestrator with the PO, not workers): `grill-with-docs`, `to-spec`, `to-tickets`; see `skills/orchestrator/SKILL.md`.
- **Commands** (`/orchestrator`, `/researcher`, `/solution-architect`, `/init-team`, `/project-health`): sessions the PO starts and chats with directly; the Orchestrator never dispatches them.
- **Solution research** (`skills/researcher/references/solution-research.md`): read-only subagents the Orchestrator or Builder calls to find existing solutions; not a role, so the dashboard has no row for it.
- **QC command** (`/qc [scope]`, user-invoked only): tests a change across function, UI/UX, API, database, performance, security and reliability, loading each area's listed skills only when that area applies, and reports reproduced findings. `team solo --role qc` tracks it as an Orca Task (role `qc`, dashboard group verify) on the current branch; `team submit` completes it.

Role ids (Task title prefix, `models.roles`, dashboard): `builder`, `reviewer`, `support-engineer`.

## Layout

- `bin/setup`: install, link and check skills and the `team` CLI
- `bin/e2e-live [dir]`: scaffold a scratch repo with cheap models and print the Orchestrator steps for a live e2e Run of `team`; test in `bin/tests/e2e-live.test.sh`
- `cli/`: the `team` CLI, a standalone pnpm package (see `cli/README.md`)
- `skills/team-*/`: worker skills (see "Workers and commands" above), one file each
- `skills/qc/`: `/qc` command; `kit/skills-lock.json` pins its area skills, installed on first use into `kit/.agents/` (ignored), outside every agent's skill list
- `skills/orchestrator/SKILL.md`: the Orchestrator skill; Orca commands come from the version-matched skills
- `skills/init-team/references/config-schema.md`: project config schema and defaults; platform and model presets live beside it
- `skills/`: skills the team wrote
- `skills-lock.json`: the downloaded skills `bin/setup` installs
- `bin/team` (TypeScript in `cli/`): the CLI for the mechanical steps: `/init-team` model discovery (`team agents`), and the Orchestrator's Run, worktree, Task spec, Task, Dispatch, review rounds, status and close; tests in `bin/tests/team.test.sh`
- `templates/`: file templates for projects
- `diagrams/`: architecture diagrams
- `docs/`:  docs site (GitHub Pages); diagrams are `?embed=1` iframes sized from `style="--w; --h"` (the diagram's viewBox); update both when a re-render changes the viewBox
- `orca-plugin/`: the Orca plugin `local.team-dashboard`: the history ledger and the dashboard panel (Overview, Tasks, Agents tools, CLI tools); it opens no port (see `orca-plugin/README.md`)

## Metrics

The dashboard computes token and fix-round metrics per Orca Run and per session. Compare Runs before changing the process.

- Fix rounds: distinct round numbers in `.team/<feature>/reports/*-builder-r<N>*.md`; a Run without reports uses its Orca Task Measurement rounds.
- Gate 2 findings: count of `- Gate 2 finding: <what>` lines in `.team/<feature>/decisions.md`. Whoever ran Gate 2 records each problem that sent work back using that line. Record `- Gate 2: no findings` when Gate 2 sends no work back. The dashboard no longer counts them; the retro reads them.
- Tokens: session usage plus tokens attributed to linked Orca Run IDs, including workers and Orchestrators on other branches, within the selected time range.

## Dashboard

The local dashboard shows Run metrics and token usage. 

The Orca plugin `local.team-dashboard` shows it in Orca's sidebar panel while Orca runs (`orca plugin open local.team-dashboard --panel tasks`); the Orchestrator's close report is `node orca-plugin/ledger/run-report.ts <run-id>`. Layout, how to run and how to verify (tests, `orca plugin check`, type check): `orca-plugin/README.md`, the only place those commands are written down.
