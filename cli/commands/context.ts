import type { CommandContext } from '@stricli/core';

/** What a command implementation reads from `this`. */
export type Context = CommandContext & {
  /** The feature given before the action; undefined: team infers it. */
  readonly feature: string | undefined;
};
