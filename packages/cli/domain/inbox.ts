// The team repo's inbox, folded from its store: team-scoped findings of every project, grouped by key.
import { field, type TeamEvent } from './events.ts';

/** The feature feedback is recorded under. It belongs to no Run, and `@` keeps it from being a slug: no Run can take this name. */
export const inboxFeature = '@inbox';

type Source = { readonly project: string; readonly feature: string; readonly run_id: string };

export type InboxItem = {
  readonly key: string;
  readonly count: number;
  /** `triaged`: `feature` takes it; `handled`: that feature's Run is closed. */
  readonly state: 'open' | 'triaged' | 'handled' | 'declined';
  readonly feature?: string;
  /** Oldest first, one per report. */
  readonly sources: readonly Source[];
  /** Of the latest report. */
  readonly problem: string;
  readonly proposal: string;
};

/** The team repo's own team findings count too: `team retro add` records them there once, as `retro.finding`. */
const isFeedback = (event: TeamEvent): boolean => event.type === 'feedback.received' || (event.type === 'retro.finding' && field(event, 'scope') === 'team');

/** `events` of the team repo's store in `seq` order; most frequent key first, then by key. The latest triage of a key decides its state. */
export function inboxItems(events: readonly TeamEvent[], closed: ReadonlySet<string>, teamHome: string): InboxItem[] {
  const triaged = new Map(events.filter(({ type }) => type === 'feedback.triaged').map((event) => [field(event, 'key'), field(event, 'feature')]));
  const groups = Map.groupBy(events.filter(isFeedback), (event) => field(event, 'key'));
  return [...groups]
    .map(([key, of]): InboxItem => {
      const latest = of.at(-1) as TeamEvent;
      const feature = triaged.get(key);
      return {
        key,
        count: of.length,
        ...stateOf(feature, closed),
        sources: of.map((event) =>
          event.type === 'feedback.received' ? (event.data.source as Source) : { project: teamHome, feature: event.feature, run_id: event.runId },
        ),
        problem: field(latest, 'problem'),
        proposal: field(latest, 'proposal'),
      };
    })
    .toSorted((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'en'));
}

/** `feature`: undefined when never triaged, '' when declined. */
function stateOf(feature: string | undefined, closed: ReadonlySet<string>): Pick<InboxItem, 'state' | 'feature'> {
  if (feature === undefined) {
    return { state: 'open' };
  }
  if (feature === '') {
    return { state: 'declined' };
  }
  return { state: closed.has(feature) ? 'handled' : 'triaged', feature };
}
