// What a use case returns: the effects to apply and the events to record, or a refusal.
import type { NewEvent } from './events.ts';

/** Every effect is idempotent: `key` names what it makes, so applying it again reuses it. */
export type Effect =
  | { readonly kind: 'git.ensureBranch'; readonly key: string; readonly branch: string }
  | { readonly kind: 'orca.ensureTask'; readonly key: string; readonly role: string; readonly ticket: string }
  | { readonly kind: 'orca.dispatch'; readonly key: string; readonly taskKey: string; readonly catalog: string };

export type Warning = { readonly policy: string; readonly message: string; readonly fix: string };

export type Decision =
  | { readonly kind: 'plan'; readonly effects: readonly Effect[]; readonly events: readonly NewEvent[] }
  | { readonly kind: 'refusal'; readonly message: string; readonly fix: string };

export const plan = (events: readonly NewEvent[], effects: readonly Effect[] = []): Decision => ({ kind: 'plan', effects, events });

export const refuse = (message: string, fix: string): Decision => ({ kind: 'refusal', message, fix });
