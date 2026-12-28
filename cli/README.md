# team CLI

A standalone package: it imports nothing from `orca-plugin/` (lint refuses an import that leaves `cli/`). `lint` also runs the bypass-marker and tracked-symlink scan (`scripts/check-loosening.mjs`); the `cli/` install is all it needs. Checks: `pnpm --dir cli typecheck`, `lint`, `format:check`, `check:unused`, `check:duplicates`, `test`.

`bin/team` runs `bin/team.mjs` with Node 24: the esbuild bundle of `main.ts`, committed, so no `node_modules` is needed. After a source change run `pnpm --dir cli bundle` and commit the result; `pnpm --dir cli bundle:check` fails otherwise. Sources are erasable syntax with `.ts` imports. `main.ts` routes argv to `commands/`.

The one library in the bundle is `@stricli/core` (routing, flags, help). `pnpm --dir cli install` (`bin/setup` does it) is for development.

Modules: `commands/`, `state/`, `orca/`, `config/`, `workspace/`, `agents/`, `records/`, `report/`, `checks/`; each has a README. `commands/` imports modules; a module never imports `commands/` (lint: `boundaries`; a file in a folder without a category in `eslint.config.mjs` fails too). `tests/` holds the `node:test` files, which run side by side in a file (`test` from `tests/fixture.ts`, one scratch dir each); `bin/tests/*.test.sh` are end-to-end smoke tests through `bin/team`.
