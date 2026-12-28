# commands

Purpose: one file per command: a `Command` declaration (summary, forms with flags and help, refusals, example) and its handler.

Exports: `registry.ts` (ported commands), `help.ts` (`team --help`, `team <cmd> --help`), `legacy.ts` (commands still run by `bin/team-legacy`).

To port a command: add `<cmd>.ts`, list it in `registry.ts`, delete its `legacy.ts` row and its code in `bin/team-legacy`.
