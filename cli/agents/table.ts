// `team agents`: the inventory as a short table.
import type { Agent } from './inventory.ts';

const efforts = (levels: string[] | null) => (levels?.length ? levels.join('|') : 'none');

/** Model ids by provider prefix, the first twelve of each. */
function models({ models: all }: Agent) {
  const groups = Object.groupBy(all, (m) => (m.id.includes('/') ? (m.id.split('/')[0] ?? '') : ''));
  return Object.entries(groups).map(([provider, members = []]) => {
    const ids = members.map((m) => m.id.slice(provider ? provider.length + 1 : 0));
    return `  models${provider ? ` ${provider}/` : ''} (${String(ids.length)}): ${ids.slice(0, 12).join(', ')}${ids.length > 12 ? ', ...' : ''}`;
  });
}

export function table(agents: Agent[]) {
  const lines = agents.flatMap((a) => [
    `${a.id}${a.orcaDefault ? ' (Orca default)' : ''}: ${a.cli ?? 'no CLI on PATH'}`,
    `  launch: --model ${a.launch.model ? 'yes' : 'no'}, --effort ${a.launch.model ? efforts(a.launch.effort) : 'no'}`,
    `  own default: ${a.default.model ?? '-'}${a.default.effort ? ` / ${a.default.effort}` : ''}`,
    ...models(a),
    ...(a.notes ? [`  note: ${a.notes}`] : []),
    ...(a.source ? [`  source: ${a.source}`] : []),
  ]);
  return [...lines, 'Full lists and per-model effort levels: team agents --json'].join('\n');
}
