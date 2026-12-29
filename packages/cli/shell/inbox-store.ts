// The team repo's store, where the inbox lives.
import { join } from 'node:path';
import type { EventStore } from '../ports/event-store.ts';
import type { Deps } from './deps.ts';

/** Throws one line with the fix. A team home that is not there is not created. */
export async function withInboxStore<T>(deps: Deps, work: (store: EventStore) => T): Promise<T> {
  const path = join(deps.teamHome, '.team', 'team.db');
  try {
    if (!(await deps.isDirectory(deps.teamHome))) {
      throw new Error('no such directory');
    }
    const store = deps.openStore(path);
    try {
      return work(store);
    } finally {
      store.close();
    }
  } catch (error) {
    const why = (error as Error).message.replaceAll(/\s+/g, ' ');
    throw new Error(`${path}: ${why}; fix: set AGENT_TEAM_HOME to the team repo and make its .team/ writable`, { cause: error });
  }
}
