// `team inbox`: a query. What is left after the declined items.
import type { InboxItem } from '../domain/inbox.ts';

export const inboxList = (items: readonly InboxItem[]): InboxItem[] => items.filter(({ state }) => state !== 'declined');

export const inboxLines = (items: readonly InboxItem[]): string =>
  items.length === 0
    ? 'inbox is empty\n'
    : items
        .map(
          ({ key, count, state, feature, problem, proposal, sources }) =>
            `${key} (${String(count)}) ${state}${feature ? `: ${feature}` : ''}\n  problem: ${problem}\n  proposal: ${proposal}\n` +
            `  from: ${[...new Set(sources.map((source) => `${source.project} (${source.feature}, ${source.run_id})`))].join(', ')}\n`,
        )
        .join('');
