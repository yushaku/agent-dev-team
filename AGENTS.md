# Agent team

This repo is a process for a team of coding agents in Orca: skills hold the judgement, the `team` CLI (`packages/cli/`, run as `bin/team`) holds the mechanics, `packages/orca-plugin/` shows the Runs. The direction of every change: move mechanical Orchestrator work out of skill prose and into `team`, until `skills/orchestrator/SKILL.md` says only *when* and *why*, never *how*.

## What to automate

A step is mechanical when two Orchestrators would do it the same way: the same command sequence, file edit, id lookup or check. Those belong in `team`; a step that needs the PO or weighs trade-offs stays in the skill.

Find them in:

- `skills/orchestrator/SKILL.md`: every step it spells out as commands or ordering.
- `team inbox` first: team-scoped retro findings from every project.
- `.team/*/retro.md` (Friction, Scripts, hand-step notes) and `.team/SCRIPTS.md` when present: steps done by hand in real Runs. A script there that needs Run state or helps every project becomes a `team` command.

Automating a step means:

- The command does the whole step and prints the next one; the Orchestrator never assembles ids, paths or order itself.
- A wrong order or state is a refusal with the fix in its message, tested with a refused case.
- In the same change, delete the prose the command replaces from every skill and README. `team <cmd> --help` is the single source of truth for flags and refusals; skills point at the command.

## Built for change

The CLI will be rewritten piece by piece many times. Keep each piece cheap to replace:

- The contract is the CLI surface (commands, flags, output, refusals) and the `event` table with its event types. Everything behind them (module layout, projections, helpers) is internal: change it freely and update every reader in the same commit.
- Module boundaries are enforced by `packages/cli/eslint.config.mjs`. When a boundary blocks the right design, change the boundary and `packages/cli/README.md` together.
- Delete what has no user: a command, flag, state field or helper that no skill, test or reader needs goes, along with its docs.

## Fix the root

Patches pile up when the model under them is wrong. Signs: a second flag for a special case, a refusal guarding a state that should not exist, a "bind/restore/rebind" step after the fact, the third fix to the same command. Then stop patching: name the wrong assumption, redesign that module from the contract inward, and replace it whole. Tests at the CLI surface stay; tests of the old internals go with them.

## Writing

Skills, READMEs and this file are read by agents every run. Each line must change what an agent does; delete restatements of `--help`, `package.json` or the directory layout. Load `writing-for-agents` before editing one.

## Working on the CLI

Load the `team-cli-dev` skill. Checks are listed in `packages/cli/README.md`. `bin/team.mjs` is a generated bundle: the pre-commit hook (`.githooks/`, enabled by `bin/setup`) rebuilds it from `packages/cli/`.
