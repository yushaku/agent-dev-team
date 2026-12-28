# team CLI

A standalone package: it imports nothing from `orca-plugin/` (lint refuses an import that leaves `cli/`). `lint` also runs the bypass-marker scan (`scripts/check-loosening.mjs`); the `cli/` install is all it needs. Checks: `pnpm --dir cli typecheck`, `lint`, `format:check`, `check:unused`, `check:duplicates`, `test`.

`bin/team` runs `main.ts` with Node 24 (type stripping: erasable syntax, imports end in `.ts`, no build). `main.ts` routes argv to `commands/`.

The one runtime dependency is `@stricli/core` (routing, flags, help): `pnpm --dir cli install` in the checkout `team` runs from (`bin/setup` does it), or `bin/team` refuses.

Modules: `commands/`, `state/`, `orca/`, `config/`, `workspace/`, `agents/`, `records/`, `report/`, `checks/`; each has a README. `commands/` imports modules; a module never imports `commands/` (lint: `boundaries`; a file in a folder without a category in `eslint.config.mjs` fails too). `tests/` holds the `node:test` files, which run side by side in a file (`test` from `tests/fixture.ts`, one scratch dir each); `bin/tests/*.test.sh` are end-to-end smoke tests through `bin/team`.
