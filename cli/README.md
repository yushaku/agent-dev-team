# team CLI

A standalone package: it imports nothing from `orca-plugin/` (lint refuses an import that leaves `cli/`). `lint` also runs the plugin's bypass-marker scan over `cli/`, so it needs the `orca-plugin` install. Checks: `pnpm --dir cli typecheck`, `lint`, `format:check`, `check:unused`, `check:duplicates`, `test`.

`bin/team` runs `main.ts` with Node 24 (type stripping: erasable syntax, imports end in `.ts`, no build). `main.ts` routes argv to `commands/`; unported commands go to `bin/team-legacy`.

The one runtime dependency is `@stricli/core` (routing, flags, help): `pnpm --dir cli install` in the checkout `team` runs from (`bin/setup` does it), or `bin/team` refuses.

Modules: `commands/`, `state/`, `orca/`, `config/`, `workspace/`, `agents/`, `records/`, `report/`; each has a README. `commands/` imports modules; a module never imports `commands/` (lint: `boundaries`). `tests/` holds the `node:test` files; `bin/tests/*.test.sh` are the black-box suites.
