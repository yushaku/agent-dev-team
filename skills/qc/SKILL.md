---
name: qc
description: "/qc [scope]: a QC engineer tests AI-written changes across seven areas and reports reproduced defects, so the human reviews a short report instead of the whole diff."
disable-model-invocation: true
---

# QC

Scope is the argument (branch, PR, commit range, feature); default: the current branch against its merge-base with the base branch.

## Steps
1. **Track:** `team solo <feature> --role qc --goal "QC <scope>"` (feature: the scope's `.team/<feature>` when it has one, else a slug of the branch). It creates the Orca Task on the dashboard and prints the prefilled report path; the same command resumes.
2. **Intent:** read the PR body, the `.team/<feature>/` spec and tickets, and the commits. Done when every behavior the change promises is listed as an acceptance check. Ask the PO one question when the intent is unclear.
3. **Triage:** map the changed files and their callers to the areas below. Done when each area is marked `applies` (with the files that trigger it) or `skip` (with the reason).
4. **Test** each `applies` area: read its reference, load its skills, run its checks against a local or staging build. Done when every check has a verdict `pass`, `fail` or `not checked` (with what blocked it), backed by evidence.
5. **Report:** fill the printed report, then `team submit <report>`; it completes the Task. Send the PO the summary. Done when submit prints `Task …: completed`.

| Area | Reference | Triggered by |
|---|---|---|
| Function & business | `references/functional.md` | always |
| UI & UX | `references/ui-ux.md` | screens, components, styles, copy |
| API & third parties | `references/api.md` | endpoints, clients, webhooks, SDKs, queues |
| Database & SQL | `references/database.md` | schema, migrations, queries, ORM models |
| Performance & load | `references/performance.md` | hot paths, loops over data, bundles, new queries |
| Security | `references/security.md` | auth, input, uploads, secrets, dependencies, CI |
| Reliability, compatibility & deploy | `references/reliability.md` | config, error handling, contracts, infra, CI/CD |

## Area skills
Each reference names its skills. Load one by reading `$AGENT_TEAM_HOME/skills/qc/kit/.agents/skills/<name>/SKILL.md` (team root default `~/.agents/teams`). When the file is missing, run once: `cd $AGENT_TEAM_HOME/skills/qc/kit && npx -y skills experimental_install -a codex --frozen-lockfile </dev/null`. Load only the skills of `applies` areas, and from that list only.

## Rules
- **Black box first:** drive the running app, API or CLI like a user; read the code to aim the tests and explain the cause.
- **Reproduced:** a finding carries steps, expected versus actual, and evidence (command output, log, screenshot, query plan). A risk seen only in code is a `suspect` with its code path.
- **Severity:** `blocker` (data loss, security hole, broken acceptance check), `major` (wrong behavior a user meets), `minor` (everything else). Style is out of scope.
- **Hands off product code:** write probes, scripts and screenshots under `.team/<feature>/qc/`; propose each fix and its regression test in the report.
- **Safe targets:** local or staging with synthetic data. Load tests, destructive actions and real third-party calls wait for the PO's OK.

## Report
Verdict word first in `## Result`: `ship`, `fix first` (any blocker), `needs human` (a check only a person can judge) or `blocked` (no build to test; the Task stays open). `## Evidence` holds the coverage, `## Findings` the findings, `## Human review` the spots for the PO.
