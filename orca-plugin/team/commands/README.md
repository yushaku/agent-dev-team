# commands

Purpose: the Stricli commands, one spec and one implementation each.

- `<cmd>.spec.ts`: flags with briefs, `brief`, `fullDescription` (refusals and an example), the route map. Read this to learn a command.
- `<cmd>.impl.ts`: what runs, loaded lazily by the spec's `loader`.

Exports: `app.ts` (the application, the ported commands, `[feature]` handling, error messages), `legacy.ts` (commands still run by `bin/team-legacy`), `context.ts` (what `this` holds in an implementation).

To port a command: add its spec and impl, list it in `ported` in `app.ts`, delete its `legacy.ts` row and its code in `bin/team-legacy`. Flag objects have no prototype (`flags()` in `gate.spec.ts`): Stricli would accept `--constructor` otherwise. A required flag or positional is declared required, so USAGE shows it; `<cmd>.rules.ts` holds what is said when it is missing, used by `app.ts` and by the impl for an empty value. `app.ts` rewrites the argument forms Stricli misreads (`normalize`).
