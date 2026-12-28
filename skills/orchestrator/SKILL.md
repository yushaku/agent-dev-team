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
| Reviewer `pass` | `team accept` (opens `gate2`) |
| `partial`, `blocked`, `failed`, `inconclusive` | your call: send back, re-scope or ask the PO |
| Worker failed to launch (CLI, auth, quota) | `team retry <role> --reason "<error>"` |

5. **Deliver:** when the PO answers Gate 2, `team gate resolve gate2 --answer "<answer>"`, then `team close` (`--merge` only on an explicit PO request; `--remove-worktree` when done).

## Defaults (change them when the job needs it)

- One Builder, one Reviewer; research is a subagent call, not a role. Add a Support Engineer for read-only investigation, parallel Builders in child worktrees only for independent tickets.
- Models: catalog and tiers from config (`team agents --check`).
- Two failed fix rounds: ask the PO (`team fix` refuses round 3 until `--round 3`).
- You read reports, config and `.team/` artifacts; workers read code and full logs.
- Need Orca beyond `team` (browser, DEV terminal, relocating coordination): load `orca-cli`.
