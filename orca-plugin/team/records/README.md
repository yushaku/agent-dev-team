# records

Purpose: the records a feature keeps one file each, written only by `team`.

Exports: `finding.ts`: `readFindings`, `findingOf`, `nextId`, `writeFinding` (call the last two under `withLock`), and the allowed `axes`, `severities`, `statuses`.

Used by: `finding`.
