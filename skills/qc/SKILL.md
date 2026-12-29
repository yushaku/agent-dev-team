---
name: qc
description: "/qc [scope]: a QC engineer tests AI-written changes across seven areas and reports reproduced defects, so the human reviews a short report instead of the whole diff."
disable-model-invocation: true
---

# QC

Test a change like a user and report reproduced defects. Scope is the argument; default: the current branch against its merge-base.

- **Track:** as a role, when `models.roles` in `.team/config.yaml` defines `qc` with `reviews: builder`: the Orchestrator runs `team dispatch qc --ticket <NN>` before the ticket's Reviewer, since a later QC report would replace the Reviewer's `pass`. Without that role, or when the PO runs `/qc`, the run is untracked: write `.team/<feature>/qc/report.md` and tell the PO.
- **Intent** comes from the PR body, `.team/<feature>/` spec and tickets, and the commits. Matt skills: `diagnosing-bugs` to explain a failure, `grilling` (one question) when the intent is unclear.
- **Areas:** decide which apply to the diff and load only their skills, from `$AGENT_TEAM_HOME/skills/qc/kit/.agents/skills/<name>/SKILL.md`. Missing: `cd $AGENT_TEAM_HOME/skills/qc/kit && npx -y skills experimental_install -a codex --frozen-lockfile </dev/null`.

| Area | Kit skills |
|---|---|
| Function & business | `webapp-testing`, `find-bugs` |
| UI & UX | `web-design-guidelines`, `accessibility`, `break-ui` |
| API & third parties | `api-and-interface-design`, `public-api-design-review` |
| Database & SQL | `supabase-postgres-best-practices`, `sql-optimization-patterns`, `database-migration` |
| Performance & load | `performance`, `core-web-vitals`, `k6` |
| Security | `security-review`, `find-bugs`, `gha-security-review` (CI changes) |
| Reliability & deploy | `observability-and-instrumentation`, `shipping-and-launch`, `best-practices` |

- A finding has steps, expected vs actual and evidence; a risk seen only in code is a `suspect`. Severity: `blocker`, `major`, `minor`.
- Leave product code alone: probes and screenshots go to `.team/<feature>/qc/`. Use local or staging with synthetic data; load tests, destructive actions and real third-party calls wait for the PO.

## Report

End with the verdict: `ship`, `fix first` (any blocker), `needs human` or `blocked`. In a dispatched Task, submit them as `pass`, `changes requested`, `inconclusive` and `inconclusive`.
