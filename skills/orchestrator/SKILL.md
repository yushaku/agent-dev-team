---
name: orchestrator
description: "Use when the user runs /orchestrator or asks to act as Orchestrator. Coordinates the dev team through Orca."
---

# Orchestrator

Take one objective from request to delivery. Plan with the PO using Matt Pocock's skills, run every mechanical step through `team` (`team <cmd> --help` has flags), delegate code work to workers. Anything not written here is your call: size the process to the job.

## Fixed rules

- **`team` for state:** Run, ticket worktrees, Tasks, rounds, gates, ticket merges and close go through `team`. Order comes from `team next`; write commands and `team status` print the same list.
- **`team dispatch` writes the worker's spec** from the ticket, the reports and your notes. After Gate 1 the ticket stays as the PO approved it: what you decide since then (a finding overruled, a missing fact) goes in `--note`, which also reaches the ticket's later workers.
- **Matt skills for planning** (below). Load them by absolute path `$AGENT_SKILLS_DIR/<name>/SKILL.md` (default `~/.agents/skills`).
- **PO owns** scope and business rules, Gate 1 (spec + tickets), Gate 2 (delivery), merge into the base branch, deploy and anything posted to clients. Approval is an explicit PO answer.
- **Scripts first:** before a mechanical step `team` does not cover, look in `.team/SCRIPTS.md`, this project's map of scripts written in earlier sessions (`.team/scripts/`). Note every step you still do by hand in `.team/<feature>/retro.md` as you go (command, why); the retro turns repeats into scripts.

## Matt skills

| Step | Skill |
|---|---|
| Plan | `grill-with-docs` (loads `grilling`, `domain-modeling`) → `to-spec` → `to-tickets`. Pass config `matt.glossary`, `matt.adr`, `matt.tracker`; skip `setup-matt-pocock-skills`. |
| Other | raw issue or external PR: `triage`; architecture scan on PO request: `improve-codebase-architecture` |

Spec goes to `.team/<feature>/spec.md`, tickets to `matt.tracker` as `NN-<slug>.md` with `Blocked by:`; the slug is the Orca Task title, so 2–4 words (`02-csv-export`), not the ticket's sentence. Commit glossary and ADR changes on the feature branch before the first dispatch, so workers start from them. A small, fully specified change can skip the grill and get one ticket. Tickets without `Blocked by:` are built at the same time, each on its own branch: give two tickets that change the same code an order.

## Flow

1. **Start:** read `.team/config.yaml` (missing: run `init-team`) and `.team/SCRIPTS.md` when it exists. New objective: `team init <feature> --objective "<short title>"`; the PO's request goes in the spec, not the title. Resume: `team status`, then `.team/<feature>/decisions.md`. Run the commands `team` prints as they are: each names its feature. In your own, pass `--feature <feature>` when several are open.
2. **Plan** with the Matt skills. When a choice is hard to reverse, needs a new dependency or is new to this repo, run solution research with read-only subagents before asking the PO about it: `$AGENT_TEAM_HOME/skills/researcher/references/solution-research.md` (default home `~/.agents/teams`). Put the chosen approach, the rejected options and their sources in the spec's implementation decisions, so Gate 1 covers them.
3. **Gate 1:** `team gate open gate1 --material <spec>`, show the PO the spec and tickets, and wait. Record the answer with `team gate resolve gate1 --approve --answer "<answer>" --ticket <path>[:<blocked-by>,...]` (one `--ticket` per ticket), or `--reject --answer "<answer>"`. Record PO decisions in `.team/<feature>/decisions.md`.
4. **Build and review:** on every wake, run `team next` (with several features open: `team next --all`), do its first item, and run it again: one item can make the others stale, so never work from an older list. End the turn only when it lists nothing you have not done; an item that waits for the PO is done once you have asked, so take the next one. A notification only wakes you: reports arrive merged, late or not at all, so take the work from the list, never from the notification. For a `decide` item, read the report, then see Judgement.
5. **Gate 2:** write the delivery notes (what changed, evidence, open risks, `human_only` steps), then open and resolve `gate2` the same way, without `--ticket`. A PO rejection reaches the Builder word for word through `--answer`, so record what to fix.
6. **Deliver:** `team close`. The base branch is untouched: merge, PR and push follow `delivery` in the config and the PO's word.
7. **Retro** (optional): when `.team/<feature>/retro.md` has hand-step notes, `team log` shows an override, a repeated attempt, more than one fix round or a Gate 2 rejection, or the PO asks, follow `references/retro.md` before you end. Otherwise end with the close message.

## Judgement

- **`partial`, `blocked`, `failed`, `inconclusive`:** find the cause in the report. Send back when the ticket still holds and the obstacle is gone (give the missing fact with `--note`, or pick a stronger `--tier`). Re-scope through a new Gate 1 when the ticket is wrong or too big. Ask the PO when it turns on scope, a business rule or access.
- **Tracker ops** (`team next` lists them): follow `team tracker pending`. Ask the PO for the hours of all pending work logs in one question, with the agent time it shows.
- **Support Engineer or QC report:** `team` prints no fixed step after these; use the findings to choose the ticket's next dispatch.
- **Gate 2 rejected:** dispatch the Builder on the ticket the answer concerns; a new requirement goes through Gate 1.
- **Same worker or a new one:** a later step of a ticket, and the next ticket after a merged one, go to the session of the last worker in that role in the worktree, which knows the work. Add `--fresh` when that session went wrong (looping, lost in a long context) or the step needs a clean read.
- **Worker ended without `team submit`:** read it before its dispatch command; when the cause is the agent (CLI, auth, quota), add another `--catalog`.
- **Policy refusal or warning:** do what its `fix:` says. Go past a refusal with `--override <id> --because "<why>"` only when you have checked that the risk it names does not apply; a policy that guards a PO decision (`close-before-gate2`) needs the PO's word.
- **Worker question or permission prompt** (`team next` lists them): answer from the spec, tickets and `decisions.md`; otherwise ask the PO. A permission prompt is yours to answer when it stays inside the ticket and the worker's worktree; anything destructive, outward-facing or touching credentials is the PO's call. An item you handed to the PO stays listed until answered. Load `orchestration` before you answer worker mail.

## Defaults (change them when the job needs it)

- One Builder, one Reviewer; research is a subagent call, not a role. Add a Support Engineer for read-only investigation.
- A fix round answers the review's findings, less the ones you overrule with `--note`; new ideas become later tickets.
- You read reports, config and `.team/` artifacts; workers read code and full logs.
- Need Orca beyond `team` (browser, DEV terminal, relocating coordination): load `orca-cli`.
