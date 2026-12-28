# Scripts map

Find the script for the moment you are in. Paths are relative to the team root (`$AGENT_TEAM_HOME`, default `~/.agents/teams`). Flags and details live in each script's help (`team help`, `bin/setup --help`) or the linked README; this page only says when to run what.

Team-wide scripts only. A script that serves one project lives in that project's repo and its own `SCRIPTS.md`.

Before doing a mechanical step by hand, look here. A step you repeat by hand that is not here is a script candidate for the retro (`skills/orchestrator/SKILL.md`, "Retro"). Every new script gets a row here; `bin/check-scripts-map` fails until its whole name is in this file.

## Machine setup

| When | Run | Who |
|---|---|---|
| New machine, after `git pull`, after adding a skill to `skills/` or `skills-lock.json` | `bin/setup` (`--opencode` also links OpenCode commands) | PO |
| Check skills and `team` are installed and no link is stale, change nothing | `bin/setup --check` | anyone |
| Check which agents and models this host has; validate `models` in config | `team agents`, `team agents --check` | Orchestrator, `/init-team` |
| Which Orca terminal/session am I | `team whoami` | anyone |

## Orchestrator, one Run

| When | Run |
|---|---|
| New objective | `team init <feature> --objective "<text>"` |
| PO-invoked QC session needs its own Run and Task | `team solo <feature> --role qc --goal "<text>"` |
| Spec and tickets ready for the PO (Gate 1), or any PO decision | `team gate open <name> --material <path>`; after the answer `team gate resolve <name> --answer "<text>"`; open gates: `team gate list` |
| Dispatch a worker on a ready ticket | `team start builder --catalog <alias> --ticket <path>` (`team spec` + `team task` + `team dispatch` in one step; use those three only to change something between them) |
| Builder reports `implemented` (first build) | `team review --catalog <alias>` |
| Reviewer reports `changes requested` | `team fix` |
| Builder reports `implemented` in a fix round | `team rereview` |
| Reviewer reports `pass`, tickets left | `team start builder` on the next ticket (a new session per ticket) |
| Reviewer reports `pass`, last ticket | `team accept` (refuses files changed since the review, verifies or reuses a green log, opens Gate 2) |
| Worker failed to launch (CLI, auth, quota) | `team retry <role> --reason "<error>"` |
| Where is every Task, which reports are unprocessed | `team status` |
| What did a worker say last | `team read <task-id\|role> --last N` |
| Move the board by hand (round commands already do it) | `team board <state>` |
| Before a PR from a long-lived branch | `team pr-preflight <target>` |
| PO accepted Gate 2 | `team close` (`--merge` only on PO request, `--remove-worktree` when done) |
| Close report and metrics for the retro | `node orca-plugin/ledger/run-report.ts <run-id>` |

## Worker, inside a Task

| When | Run |
|---|---|
| Before submitting, or as Reviewer before reviewing | `team verify` (`--reuse` keeps a green log at the same clean HEAD) |
| Before a Builder submits: deleted tests, fewer assertions, skip markers, secrets, conflicts with base (`team review` and `team rereview` run it for the Reviewer) | `team precheck` |
| Report filled | `team submit <report>` (`--check` validates without sending) |

## Docs and diagrams (`skills/frappe-docs`)

`F=~/.agents/skills/frappe-docs`; order and arguments: `skills/frappe-docs/SKILL.md`.

| When | Run |
|---|---|
| Diagram rendered by archify, apply the Frappe theme | `python3 $F/scripts/archify-frappe.py <subject>.html` |
| Embed a diagram in an HTML doc (iframe sized from its viewBox) | `python3 $F/scripts/archify-embed.py <subject>.html --doc <doc.html>` |
| Markdown page (README) needs the diagram as an image | `python3 $F/scripts/archify-svg.py <subject>.html > <subject>.svg` |
| Share one self-contained file as an Orca artifact | `python3 $F/scripts/archify-bundle.py <doc.html> <doc.share.html>` (bundles `archify-bundle-runtime.js`) |

## This repo's own checks

| When | Run |
|---|---|
| Changed `bin/team` | `bash bin/tests/team.test.sh & p=$!; bash bin/tests/review.test.sh; r=$?; wait $p && [ $r = 0 ]` (both at once; fails if either fails) |
| Changed `bin/setup` | `bash bin/tests/setup.test.sh` |
| Added or renamed a script or `team` command | `bin/check-scripts-map` |
