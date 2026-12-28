# Workflow

The PO gives a change to the Orchestrator; the team delivers it reviewed, as a draft PR or a committed branch.

1. `team init` opens a Run and a feature worktree.
2. Orchestrator and PO plan with Matt Pocock's skills: `grill-with-docs` → `to-spec` → `to-tickets`, with solution research by read-only subagents when a choice is costly to get wrong. Gate 1: the PO approves spec, approach and tickets.
3. A Builder builds each ticket with `tdd` and `ponytail`, researching when stuck; `team verify` must be green to submit; a Reviewer in its own session, on a higher tier, runs `code-review`. `team review / fix / rereview` drive the rounds.
4. `team accept` opens Gate 2; the PO approves; `team close`.

Fixed: `team` holds all state, Matt skills drive planning, building and review, the PO owns scope, gates, merge and deploy. Everything else is the agents' judgment.

Rules per role: `skills/orchestrator/SKILL.md`, `skills/team-<role>/SKILL.md`. Paths are relative to `$AGENT_TEAM_HOME` (default `~/.agents/teams`); shared skills live in `$AGENT_SKILLS_DIR` (default `~/.agents/skills`).
