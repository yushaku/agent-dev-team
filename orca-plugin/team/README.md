# team CLI

`bin/team` runs `main.ts` with Node 24 (type stripping: erasable syntax, imports end in `.ts`, no runtime dependency, no build). `main.ts` routes argv to `commands/`; unported commands go to `bin/team-legacy`.

Modules: `commands/`, `state/`, `orca/`, `config/`; each has a README. `commands/` imports modules; a module never imports `commands/` (lint: `boundaries`). `tests/` holds the `node:test` files; `bin/tests/*.test.sh` are the black-box suites.
