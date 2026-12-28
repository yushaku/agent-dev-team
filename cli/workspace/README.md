# workspace

Purpose: preparing a feature checkout for workers.

Exports: `links.ts` `linkWorktree(main, worktree, links)`, `hideLinks(worktree, links)` and `ignore(checkout, name)` (info/exclude); `sandbox.ts` `claudeWriteCheck(main)` (warns when Claude workers cannot write `.team`).

Used by: `init`, `dispatch`, `solo`, `close`.
