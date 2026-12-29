// Policies: the rules about order and choice. Mechanism (record, dispatch, open) is never a policy.
// `warn` prints and goes on; `deny` stops unless `--override <id> --because "<why>"`, which is recorded.
// Use `deny` only where going on would corrupt the Run or the worktree.
import type { Severity } from './config.ts';
import type { Warning } from './plan.ts';
import type { Snapshot } from './snapshot.ts';

export type Policy<Input> = {
  readonly id: string;
  readonly severity: Severity;
  readonly check: (snapshot: Snapshot, input: Input) => { message: string; fix: string } | undefined;
};

export type Verdict = {
  readonly warnings: readonly Warning[];
  /** The first unoverridden `deny`. */
  readonly denied?: Warning;
  /** `deny` policies the caller overrode: the shell records each. */
  readonly overridden: readonly string[];
};

export function evaluate<Input>(policies: readonly Policy<Input>[], snapshot: Snapshot, input: Input, overrides: ReadonlySet<string>): Verdict {
  const warnings: Warning[] = [];
  const overridden: string[] = [];
  for (const policy of policies) {
    const severity = snapshot.config.policies[policy.id] ?? policy.severity;
    const found = severity === 'off' ? undefined : policy.check(snapshot, input);
    if (!found) {
      continue;
    }
    const warning = { policy: policy.id, ...found };
    if (severity === 'deny' && !overrides.has(policy.id)) {
      return { warnings, denied: warning, overridden };
    }
    if (severity === 'deny') {
      overridden.push(policy.id);
    }
    warnings.push(warning);
  }
  return { warnings, overridden };
}
