# Function & business

Skills: `webapp-testing` (drive a web app with Playwright), `find-bugs` (bug hunt over the branch diff); `diagnosing-bugs` when a failure has no known cause.

- **Acceptance:** each acceptance check from the intent runs end to end through the real entry point (UI, API, CLI, job).
- **Boundaries:** empty, zero, one, max, max+1, negative, null, duplicate, very long, unicode input.
- **Rules:** each business rule (pricing, rounding, quotas, permissions by role, status transitions) tested on both sides of its condition. Money uses exact decimals; dates cross timezones, DST and month ends.
- **Flows:** back, refresh, retry and double submit mid-flow; two users editing the same record.
- **Regression:** features that share the changed code or data still work.
- **Tests:** existing tests assert behavior; break the changed line in `.team/qc/work/` (or mentally) and confirm a test goes red. A test that passes with the behavior removed is a finding.
