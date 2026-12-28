# Solution research

How the Orchestrator (planning) or the Builder (mid-build) finds out who already solved a problem. Researchers are read-only subagents of the calling session: no Task, no Dispatch, no code changes. An agent without subagents does the same reading itself.

## When

- **Do it** for a choice that is hard to reverse, a new dependency or third-party integration, or a problem new to this repo where mistakes are costly (auth, payments, sync, concurrency, migrations).
- **Skip it** when the repo already has a pattern for the job, and for mechanical changes and ordinary bug fixes.

## Angles

Start with the first. If it settles the question, stop. Otherwise run the other two in parallel, each in a fresh context.

1. **Reuse:** what in this codebase, the standard library, the platform, an installed dependency or an existing service already does this?
2. **Precedent:** how did established teams or projects solve it, at what scale, and what did they later regret or drop?
3. **Failure:** where does the most common approach break? Look in postmortems, issue trackers and accounts of migrating away.

## Brief

Give each researcher the question, our scale and constraints, what is already ruled out, and where to stop. Leave out the answer you expect. Prefer primary sources: official docs, source code, the team's own write-up. Web queries never carry client names, private code or credentials.

## Result

At most one page: two or three options, always including "do nothing or use what we have". For each: what it costs, the scale it was built for, how it fails, and links or `file:line`. Then one recommendation, what would change it, and what could not be verified.

The caller opens the sources its decision rests on before relying on them. A large company's design is evidence about its scale, not a reason to copy it.
