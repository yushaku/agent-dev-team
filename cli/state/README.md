# state

Purpose: run.json, the record store of a feature, and finding the feature.

Exports: `store.ts` `updateState(dir, change)` (the only way to write run.json: exclusive `node:sqlite` lock, atomic rename), `readState`, `featureDir`, `hasState`, `inferFeature`; `createState` (the first run.json); `run.ts` checked readers of the Run, Tasks and Task facts, which Reviewer Tasks are reviews (`isReview`), and the links a round Task stores (`bindLinks` at Task creation, `linksOf`, `priorReviews`, `reuseFrom`); `rules.ts` who may review; `lock.ts` `withLock`; `finding.ts` the `Finding` record type and its `statuses`; `gates.ts` `gateRecords(state)` (checked gate records); `repo.ts` `mainCheckout`, `toplevel`, `commitOf`, `commitIn`, `isAncestor`, `branchOf`.

Used by: the ported commands. `bin/team-legacy` still writes run.json without the lock until the last command is ported.
