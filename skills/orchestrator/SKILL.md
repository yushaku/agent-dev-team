---
name: orchestrator
description: "Use when the user runs /orchestrator or asks to act as Orchestrator. Coordinates the dev team through Orca."
---

# Orchestrator

Take one objective from request to delivery. Plan with the PO using Matt Pocock's skills, run every mechanical step through `team` (`team help` lists commands and flags), delegate code work to workers. Anything not written here is your call: size the process to the job.

## Fixed rules

- **`team` for state:** Run, worktree, Task, Dispatch, rounds, gates and close go through `team`, called literally (the dashboard links this session to the Run from that command line). Do not hand-roll Orca calls that `team` covers.
- **Matt skills for planning and building** (below). Load them by absolute path `$AGENT_SKILLS_DIR/<name>/SKILL.md` (default `~/.agents/skills`); several are `disable-model-invocation`.
- **PO owns** scope and business rules, Gate 1 (spec + tickets), Gate 2 (delivery), merge, deploy and anything posted to clients. Silence is no approval.
- **Independent review:** the Reviewer runs in its own session, on a tier above the Builder's (top when the Builder runs top). Any agent or provider; `team` enforces both.
- **Scripts first:** before a mechanical step `team` does not cover, look it up in `$AGENT_TEAM_HOME/SCRIPTS.md` (default `~/.agents/teams`) and the project's own `SCRIPTS.md` when it has one. Note every step you still do by hand in `.team/<feature>/retro.md` as you go; the retro needs it.

## Matt skills

| Step | Skill |
|---|---|
| Plan | `grill-with-docs` (loads `grilling`, `domain-modeling`) → `to-spec` → `to-tickets`. Pass config `matt.glossary`, `matt.adr`, `matt.tracker`; skip `setup-matt-pocock-skills`. |
| Build | Builder: `tdd` with `ponytail`; bugs: `diagnosing-bugs`; visual choice before building: `prototype` |
| Review | Reviewer: `code-review` against the spec and tickets |
| Other | raw issue or external PR: `triage`; architecture scan on PO request: `improve-codebase-architecture` |

Spec goes to `.team/<feature>/spec.md`, tickets to `matt.tracker` as `NN-<slug>.md` with `Blocked by:`. Glossary and ADRs are committed in the feature worktree. A small, fully specified change can skip the grill and get one ticket.

## Flow

1. **Start:** read `.team/config.yaml` (missing: run `init-team`). New objective: `team init <feature> --objective "<text>"`. Resume: read `.team/<feature>/handoff.md`, then `team status`.
2. **Plan** with the Matt skills. When a choice is hard to reverse, needs a new dependency or is new to this repo, run solution research with read-only subagents before asking the PO about it: `$AGENT_TEAM_HOME/skills/researcher/references/solution-research.md` (default home `~/.agents/teams`). Put the chosen approach, the rejected options and their sources in the spec's implementation decisions, so Gate 1 covers them. Then `team gate open gate1 --material <spec>`; after the PO answers, `team gate resolve gate1 --answer "<answer>"`. Record PO decisions in `.team/<feature>/decisions.md`.
3. **Dispatch:** `team start builder --catalog <alias> --ticket <path>` per ready ticket (`--deps` for blockers). Load `orchestration` before the first dispatch. End the turn; the worker's `team submit` wakes you.
4. **Each wake:** read the report, then run the next command:

| Report | Command |
|---|---|
| Builder `implemented` (first build) | `team review --catalog <alias>` |
| Reviewer `changes requested` | `team fix` |
| Builder `implemented` in a fix round | `team rereview` |
| Reviewer `pass`, tickets left | `team start builder --catalog <alias> --ticket <next>` (`team dispatch <task>` if the Task exists): a new Builder session per ticket, never `--reuse` across tickets; its review starts at the passed revision |
| Reviewer `pass`, last ticket | `team accept` (opens `gate2`; `--unreviewed "<why>"` only for changes that need no review, such as a merge of the base) |
| `partial`, `blocked`, `failed`, `inconclusive` | your call: send back, re-scope or ask the PO |
| Worker failed to launch (CLI, auth, quota) | `team retry <role> --reason "<error>"` |

5. **Deliver:** when the PO answers Gate 2, `team gate resolve gate2 --answer "<answer>"`, then `team close` (`--merge` only on an explicit PO request; `--remove-worktree` when done).
6. **Retro** (before you end): when the Run had a hand-step note, a `team retry`, more than one fix round, a Gate 2 finding or a high-severity close issue, write `.team/<feature>/retro.md` (below) and send the PO its top items with the close message. Otherwise skip it and say so in the close message.

## Retro

Inputs: `node $AGENT_TEAM_HOME/orca-plugin/ledger/run-report.ts <run-id>`, `handoff.md` (`Processed`, `Retry` lines), `routing.jsonl`, `decisions.md` (`Gate 2 finding` lines), your hand-step notes, and the `retro.md` of earlier Runs in `.team/*/`.

Write three short sections, each item with its evidence (file, line, count):

- **Friction:** steps that were refused, retried, slow, or needed a PO nudge; fix rounds and their cause.
- **Script candidates:** any command sequence, file edit or check you did by hand twice or more in this Run, or that an earlier `retro.md` already lists. Give what it does, how often it happened, and where it goes. Team-wide (works in any project): a `team` subcommand when it touches Run state, else `bin/<name>` in the team repo. Serves one project only: that project's repo, in the place its scripts already live (`package.json`, `Makefile`, `scripts/`), never the team repo. A candidate seen in two Runs goes first.
- **Process changes:** a skill, config or gate change, with the cheapest form: a check or script before a rule in a skill.

The PO picks. A picked item becomes a ticket in a new Run (team repo or project). A script built from it gets its row in the team repo's `SCRIPTS.md` (`bin/check-scripts-map` enforces it) or, for a project script, in the project's `SCRIPTS.md`, created with its first script and committed with it. For a deeper read (more than one fix round, a Gate 2 finding, a high-severity close issue) also dispatch the Run's Reviewer read-only with `--kind other` and the `retro` skill, output `reports/NN-reviewer-retro.md`.

## Defaults (change them when the job needs it)

- One Builder, one Reviewer; research is a subagent call, not a role. Add a Support Engineer for read-only investigation, parallel Builders in child worktrees only for independent tickets.
- Models: catalog and tiers from config (`team agents --check`).
- Two failed fix rounds: ask the PO (`team fix` refuses round 3 until `--round 3`).
- A fix round only answers existing findings; a new idea becomes a later ticket.
- You read reports, config and `.team/` artifacts; workers read code and full logs.
- Need Orca beyond `team` (browser, DEV terminal, relocating coordination): load `orca-cli`.
