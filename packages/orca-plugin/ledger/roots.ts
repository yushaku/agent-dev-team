import { env as processEnv } from './config.ts';
import { realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function teamRoot() {
  const root = resolve(processEnv.AGENT_TEAM_HOME || fileURLToPath(new URL('../../..', import.meta.url)));
  if (!statSync(join(root, 'skills'), { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('AGENT_TEAM_HOME must point to a team checkout containing skills/ (' + root + ')');
  }
  return realpathSync(root);
}
