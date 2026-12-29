// The only place `team` reads the environment.
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const env = process.env;

export const featureFromEnv = (): string | undefined => env.TEAM_FEATURE;
/** The Orca CLI; a test points it at a fake. */
export const orcaBin = (): string => env.TEAM_ORCA_BIN ?? 'orca';
/** The absolute path `team` was called by, set by `bin/team`; Task specs name it. */
export const teamBin = (): string => env.TEAM_SELF ?? 'team';
export const skillsDir = (): string => env.AGENT_SKILLS_DIR ?? join(homedir(), '.agents', 'skills');
/** The team repo. Resolved, so that it compares equal to the path git names a main checkout by. */
export function teamHome(): string {
  const path = env.AGENT_TEAM_HOME ?? join(homedir(), '.agents', 'teams');
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}
