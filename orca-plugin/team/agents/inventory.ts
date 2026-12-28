// The agents Orca has installed, each with what its probe found.
import { array, object, text, unknown } from '../../ledger/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from '../orca/client.ts';
import { other, type Probe, probes, run } from './probes.ts';

export type Agent = Probe & { id: string; name: string; orcaDefault: boolean; cli: string | null };

export function inventory(): Agent[] {
  const agents = array(unknown)(object(orcaCall(['agent', 'installed'])).agents);
  if (!agents) {
    throw new Refusal('agents: orca agent installed returned no agent list');
  }
  return agents.map((entry) => {
    const a = object(entry);
    const id = text(a.id);
    const cli = run('/bin/sh', ['-c', 'command -v "$1"', 'sh', id]).trim() || null;
    const probe = probes.get(id);
    return { id, name: text(a.name), orcaDefault: a.default === true, cli, ...(probe && cli ? probe(cli) : other()) };
  });
}
