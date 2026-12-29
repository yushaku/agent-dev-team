# Retro

Inputs: `node $AGENT_TEAM_HOME/packages/orca-plugin/ledger/run-report.ts <run-id>`, `team log` (Run id, catalog and attempt per dispatch, verdicts, gate answers, overrides with their reason), the reports it names, `decisions.md` (`Gate 2 finding` lines), your hand-step notes, and the `retro.md` of earlier Runs in `.team/*/`.

Collect three kinds of item, each with its evidence (file, line, count):

- **Friction:** steps that were refused, retried, slow, or needed a PO nudge; fix rounds and their cause.
- **Scripts:** any command sequence, file edit or check you did by hand twice or more in this Run, or that an earlier `retro.md` already lists. Give what it does, how often it happened, and the script that replaces it.
- **Process changes:** a skill, config or gate change, with the cheapest form: a check or script before a rule in a skill.

Record every Friction and Process-change item with `team retro add`, one per problem:

- `--scope team`: the `team` CLI, skills, gates, or anything every project would hit. `--scope project`: this repo's scripts, config, tickets.
- `--key`: run `team retro list --all` first and reuse the key it already shows for the same problem, so recurrences count together.

Build the scripts yourself, no ticket or PO pick needed (they are session tooling, not product code):

- One file per job in `.team/scripts/<verb-noun>` (shell or the project's runtime), executable, `--help` prints usage. Parameters instead of this Run's feature, paths or ids. Run it once on this Run's data before listing it.
- Prefer changing an existing script in `.team/SCRIPTS.md` to adding a near-duplicate.
- Add or update its row in `.team/SCRIPTS.md` (create it with the first script):

  ```markdown
  # Orchestrator scripts

  | When | Run | Added |
  |---|---|---|
  | <the moment you need it> | `.team/scripts/<name> <args>` | <feature>, <date> |
  ```

- A script that would help in every project, or needs Run state `team` owns, is also a `team`-scoped finding (proposal: a new command in the team repo).

Process changes stay the PO's pick. For a deeper read (more than one fix round, a Gate 2 finding, a high-severity close issue) also run a read-only subagent with the `retro` skill on the Run's reports and `team log`.

Close message: the new or changed scripts, the top process items, and the keys of the findings sent to the team inbox.
