// The team repo's store, where the inbox lives.
import { join } from 'node:path';
import type { ProjectConfig } from '../domain/config.ts';
import type { EventStore } from '../ports/event-store.ts';
import type { Deps } from './deps.ts';

/** The team repo's config, for the hooks of what is written there. Read before the write: a broken one leaves it for a rerun. */
export async function inboxConfig(deps: Deps): Promise<ProjectConfig> {
  try {
    return await deps.config.load(deps.teamHome);
  } catch (error) {
    const why = (error as Error).message.replaceAll(/\s+/g, ' ');
    throw new Error(`${why}; fix: set AGENT_TEAM_HOME to the team repo and repair its .team/config.yaml`, { cause: error });
  }
}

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
