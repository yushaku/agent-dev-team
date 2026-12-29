// The only place `team` reads the environment.
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { telemetryDbPath } from 'telemetry';

const env = process.env;

export const featureFromEnv = (): string | undefined => env.TEAM_FEATURE;
/** The Orca CLI; a test points it at a fake. */
export const orcaBin = (): string => env.TEAM_ORCA_BIN ?? 'orca';
/** The absolute path `team` was called by, set by `bin/team`; Task specs name it. */
export const teamBin = (): string => env.TEAM_SELF ?? 'team';
export const skillsDir = (): string => env.AGENT_SKILLS_DIR ?? join(homedir(), '.agents', 'skills');
/** What the argument parser reads. */
export const parserEnv = (): Partial<Record<string, string>> => ({ STRICLI_NO_COLOR: env.STRICLI_NO_COLOR });
/** The telemetry store; none with `TEAM_TELEMETRY=off`. */
export const telemetryDb = (): string | undefined => (env.TEAM_TELEMETRY === 'off' ? undefined : telemetryDbPath(env));
/** What the agent's CLI gives its own shell commands. */
export const sessions = (): { claude?: string; codex?: string } => ({
  ...(env.CLAUDE_CODE_SESSION_ID && { claude: env.CLAUDE_CODE_SESSION_ID }),
  ...(env.CODEX_THREAD_ID && { codex: env.CODEX_THREAD_ID }),
});
/** The team repo. Resolved, so that it compares equal to the path git names a main checkout by. */
export function teamHome(): string {
  const path = env.AGENT_TEAM_HOME ?? join(homedir(), '.agents', 'teams');
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}
