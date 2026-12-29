// `team inbox triage`: a feature takes an item of the inbox, or the item is declined.
import { inboxFeature, type InboxItem } from '../domain/inbox.ts';
import { type Decision, plan, refuse } from '../domain/plan.ts';
import { isSlug } from '../domain/slug.ts';

export type TriageInput = { readonly key: string; readonly feature?: string; readonly decline: boolean; readonly because?: string };

export function inboxTriage(items: readonly InboxItem[], { key, feature, decline, because }: TriageInput): Decision {
  if (!items.some((item) => item.key === key)) {
    return refuse(`no feedback "${key}"`, 'team inbox lists the keys');
  }
  if (decline === (feature !== undefined)) {
    return refuse('give either --feature or --decline', `team inbox triage ${key} --feature <f>, or --decline --because "<why>"`);
  }
  if (feature !== undefined && !isSlug(feature)) {
    return refuse(`feature "${feature}" is not a slug`, `lowercase letters, digits and dashes: team inbox triage ${key} --feature csv-export`);
  }
  if (decline && !because?.trim()) {
    return refuse('--decline needs --because', `team inbox triage ${key} --decline --because "<why>"`);
  }
  if (!decline && because !== undefined) {
    return refuse('--because goes with --decline', `team inbox triage ${key} --feature ${feature ?? '<f>'}`);
  }
  const data = decline ? { key, because } : { key, feature };
  return plan([{ type: 'feedback.triaged', v: 1, feature: inboxFeature, runId: '-', actor: 'orchestrator', data }]);
}
