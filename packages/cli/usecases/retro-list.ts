// `team retro list`: a query. The findings in the events it is given, grouped by key.
import { field, type TeamEvent } from '../domain/events.ts';

type Finding = {
  readonly seq: number;
  readonly at: string;
  readonly feature: string;
  readonly scope: string;
  readonly problem: string;
  readonly evidence: string;
  readonly proposal: string;
};

export type FindingGroup = { readonly key: string; readonly count: number; readonly findings: readonly Finding[] };

/** Most frequent key first, then by key; findings oldest first. */
export function retroList(events: readonly TeamEvent[]): FindingGroup[] {
  const found = events.filter(({ type }) => type === 'retro.finding').toSorted((a, b) => a.seq - b.seq);
  const groups = Map.groupBy(found, (event) => field(event, 'key'));
  return [...groups]
    .map(([key, of]) => ({
      key,
      count: of.length,
      findings: of.map((event) => ({
        seq: event.seq,
        at: event.at,
        feature: event.feature,
        scope: field(event, 'scope'),
        problem: field(event, 'problem'),
        evidence: field(event, 'evidence'),
        proposal: field(event, 'proposal'),
      })),
    }))
    .toSorted((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'en'));
}

export const findingLines = (groups: readonly FindingGroup[]): string =>
  groups.length === 0
    ? 'no findings\n'
    : groups
        .map(
          ({ key, count, findings }) =>
            `${key} (${String(count)})\n` +
            findings
              .map(
                ({ feature, scope, problem, evidence, proposal }) =>
                  `  ${feature} [${scope}] ${problem}\n    evidence: ${evidence}\n    proposal: ${proposal}\n`,
              )
              .join(''),
        )
        .join('');
