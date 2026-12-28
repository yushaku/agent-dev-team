# team CLI

`bin/team` runs `main.ts` with Node 24 (type stripping: erasable syntax, imports end in `.ts`, no build). `main.ts` routes argv to `commands/`; unported commands go to `bin/team-legacy`.

The one runtime dependency is `@stricli/core` (routing, flags, help): `pnpm --dir orca-plugin install` in the checkout `team` runs from, or `bin/team` refuses. The Orca plugin itself loads without it, so nothing under `src/` or `ledger/`, and no test file, imports `team/commands/` code that uses it.

Modules: `commands/`, `state/`, `orca/`, `config/`, `workspace/`, `agents/`, `records/`, `report/`; each has a README. `commands/` imports modules; a module never imports `commands/` (lint: `boundaries`). `tests/` holds the `node:test` files; `bin/tests/*.test.sh` are the black-box suites.
