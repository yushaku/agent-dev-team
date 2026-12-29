// The shape every command takes. A use case is pure: Snapshot + input in, Decision out.
import type { Decision } from './plan.ts';
import type { Policy } from './policy.ts';
import type { Snapshot } from './snapshot.ts';

export type UseCase<Input> = {
  /** The command line after `team`, e.g. 'gate open'; also the telemetry span name. */
  readonly name: string;
  readonly policies: readonly Policy<Input>[];
  /** Also read what is uncommitted in the ticket worktrees: `git status` takes the index lock a worker may need. */
  readonly readsChanges?: boolean;
  /** Runs on a feature without a Run; every other command is refused there, before its policies. */
  readonly startsRun?: boolean;
  /** Writes to a closed Run too; every other command is refused there, before its policies. */
  readonly takesClosedRun?: boolean;
  readonly decide: (snapshot: Snapshot, input: Input) => Decision;
};
