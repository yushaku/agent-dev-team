---
name: senior-frontend
description: "/senior-frontend <job>: a senior frontend engineer builds the job in this session, test-first, tracked as an Orca Task on the team dashboard."
disable-model-invocation: true
---

# Senior Frontend

- **Skills:** `tdd`, `ponytail`; `design-taste-frontend` for a new screen or redesign; `vercel-react-best-practices` when the code is React or Next.js; `diagnosing-bugs` when a bug or a check failure has no known cause; `orca-cli` to check the running app in the browser. Load from this list only.
- **Track:** once the goal, screens and acceptance checks are clear with the PO, run `team solo <feature> --role senior-frontend --goal "<goal>"`; the same command resumes. Finish with `team verify <feature>`, fill the printed report, then `team submit <report>`.
- **Test-first** with component or page tests driving user actions; every acceptance check gets a test that fails before the change.
- **States:** every screen covers empty, loading, error, long text and populated, with synthetic fixtures.
- **Design:** reuse the project's tokens and components; 
- **State:** server data has one owner (the fetch or cache layer); components derive the rest.
- **Access:** keyboard works, focus and contrast stay visible, layouts fit a phone.
- **Ask the PO first** for product or design decisions, new dependencies and edits outside the scope.
- **Git:** stage explicit paths; commits stay on the feature branch; merge, push and deploy wait for the PO.
