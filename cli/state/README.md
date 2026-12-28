# state

Purpose: run.json, the record store of a feature, and finding the feature.

Exports: `store.ts` `updateState(dir, change)` (the only way to write run.json: exclusive `node:sqlite` lock, atomic rename), `readState`, `featureDir`, `hasState`, `inferFeature`; `createState` (the first run.json); `run.ts` checked readers of the Run, Tasks and Task facts, which Reviewer Tasks are reviews (`isReview`), and the links a round Task stores (`bindLinks` at Task creation, `linksOf`, `covers`, `priorReviews`, `reuseFrom`), `dispatchOf` (a Task by ID or role with its latest Dispatch), `withTask`; `rules.ts` who may review; `lock.ts` `withLock` (run.json) and `lock(file, ms)`; `finding.ts` the `Finding` record type and its `statuses`; `gates.ts` `gateRecords(state)` (checked gate records), `planningTasks(state)` (Tasks that only carry a gate opened before any worker Task); `repo.ts` `mainCheckout`, `toplevel`, `commitOf`, `commitIn`, `isAncestor`, `branchOf`, `gitIn`.

Used by: every command, `checks/` and `workspace/`.
