// The ports the shell runs on. main.ts builds the real ones; tests pass fakes.
import type { ConfigSource } from '../ports/config-source.ts';
import type { EventStore } from '../ports/event-store.ts';
import type { Git } from '../ports/git.ts';
import type { HookRunner, Tracker } from '../ports/integrations.ts';
import type { Orca } from '../ports/orca.ts';
import type { Sessions, Telemetry } from '../ports/telemetry.ts';

type Output = {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  /** What the argument parser colours its output by. */
  readonly outColorDepth?: () => number;
  readonly errColorDepth?: () => number;
  readonly env?: Readonly<Partial<Record<string, string>>>;
};

export type Deps = {
  readonly cwd: string;
  readonly featureFromEnv: string | undefined;
  /** What a worker's spec names: how to call `team`, and where the role skills are. */
  readonly teamBin: string;
  readonly skillsDir: string;
  /** The team repo's main checkout. */
  readonly teamHome: string;
  readonly git: Git;
  readonly orca: Orca;
  readonly config: ConfigSource;
  readonly telemetry: Telemetry;
  readonly sessions: Sessions;
  readonly tracker: Tracker;
  readonly hooks: (cwd: string) => HookRunner;
  readonly openStore: (path: string) => EventStore;
  readonly isFile: (path: string) => Promise<boolean>;
  readonly isDirectory: (path: string) => Promise<boolean>;
  readonly io: Output;
};
