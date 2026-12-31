// The one way a printed `team` command is written. It always names its feature: it may be run later, from another branch or
// worktree, or after another Run started, and a bare command would then pick another Run.
import { quoted } from './worker-spec.ts';

/** Writes a `team` command from its words; flags may follow it. */
export type Team = (command: string) => string;

export const teamOf =
  (feature: string): Team =>
  (command) =>
    `team ${command} --feature ${quoted(feature)}`;
