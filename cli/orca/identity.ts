// This session in Orca, from the environment Orca gives its terminals and the runtime's agent list.
import { array, object, text, unknown } from '../config/json.ts';
import { paneKey, terminalHandle } from '../config/env.ts';
import { orcaCall } from './client.ts';

function agents() {
  try {
    return array(unknown)(object(orcaCall(['agent', 'list'])).agents) ?? [];
  } catch {
    return []; // no runtime to ask: the session stays unknown
  }
}

export function identity() {
  const pane = paneKey();
  const me = object(pane ? agents().find((agent) => object(agent).paneKey === pane) : undefined);
  const known = (key: string) => text(me[key]) || null;
  return { terminal: terminalHandle() || null, session: known('orcaSessionId'), agent: known('agent'), kind: known('kind'), repo: known('repo') };
}
