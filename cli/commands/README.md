# commands

Purpose: the Stricli commands, one spec and one implementation each.

- `<cmd>.spec.ts`: flags with briefs, `brief`, `fullDescription` (refusals and an example), the route map. Read this to learn a command.
- `<cmd>.impl.ts`: what runs, loaded lazily by the spec's `loader`.
- `help.ts` (flag and help builders for specs), `feature.ts` (`open`: the feature and project config), `output.ts` (`say`, `note`, the `mark` line), `spec.render.ts` (the spec file's text), `rounds.impl.ts` (`review`, `fix`, `rereview`: stored verdict in, next Task out, `processed` on the earlier Task; `accept` and `precheck` use its readers), `checks.impl.ts` (`verify`, `precheck`, `pr-preflight`).

Exports: `app.ts` (the application, its commands, `[feature]` handling, error messages), `context.ts` (what `this` holds in an implementation).

To add a command: add its spec and impl and list it in `commands` in `app.ts`. Flag objects have no prototype (`flags()` in `help.ts`): Stricli would accept `--constructor` otherwise. A required flag or positional is declared required, so USAGE shows it; `<cmd>.rules.ts` holds what is said when it is missing, used by `app.ts` and by the impl for an empty value. `app.ts` rewrites the argument forms Stricli misreads (`normalize`) and refuses a value given to a flag that takes none (`refuseToggleValues`): list such flags as `toggles` in `commands`.

`spec` stores the facts of each spec in run.json (`specs.<path>`), `task` copies them onto `tasks.<id>`. The spec file is output only: commands read the facts, never the file, and `task` rewrites it from the stored text before Orca reads it. `solo` stores the same facts on its Task, with kind `qc`.
