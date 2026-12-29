// The shape every command takes. A use case is pure: Snapshot + input in, Decision out.
import type { Decision } from './plan.ts';
import type { Policy } from './policy.ts';
import type { Snapshot } from './snapshot.ts';

export type UseCase<Input> = {
  /** The command line after `team`, e.g. 'gate open'; also the telemetry span name. */
  readonly name: string;
  readonly policies: readonly Policy<Input>[];
  /** Load `snapshot.delivery`: Git calls the other commands do not need. */
  readonly readsDelivery?: boolean;
  /** Runs on a feature without a Run; every other command is refused there, before its policies. */
  readonly startsRun?: boolean;
  readonly decide: (snapshot: Snapshot, input: Input) => Decision;
};
