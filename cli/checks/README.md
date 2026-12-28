# checks

Purpose: the mechanical checks of a workspace, with their logs in `<feature>/logs/`.

Exports: `verify.ts` `verifyAtHead` (`team verify`), `runVerify(project, cwd, log)`, `verifyLog`, `isGreen(log, project)`; `precheck.ts` `precheck(range)` (must/look lines and ticket criteria, one log per set of inputs); `preflight.ts` `preflight(cwd, target, remote)`.

Used by: `verify`, `precheck`, `pr-preflight`, `submit`, `accept`, `close`, `review`, `rereview`.
