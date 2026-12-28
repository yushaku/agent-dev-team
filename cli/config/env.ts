// The only place `team` reads the environment.
import { homedir } from 'node:os';
import { join } from 'node:path';

export const env = process.env;
export const orcaBin = () => env.TEAM_ORCA_BIN || 'orca';
export const orcaEnvironment = () => env.TEAM_ORCA_ENV || 'local';
export const featureFromEnv = () => env.TEAM_FEATURE || '';
export const userHome = () => env.HOME || homedir();
export const claudeConfigDir = () => env.CLAUDE_CONFIG_DIR || join(userHome(), '.claude');
export const skillsDir = () => env.AGENT_SKILLS_DIR || join(userHome(), '.agents/skills');
/** Set by Orca in the terminals it opens. */
export const terminalHandle = () => env.ORCA_TERMINAL_HANDLE || '';
export const paneKey = () => env.ORCA_PANE_KEY || '';
/** The path `team` was called by (set by bin/team): Task specs name it. */
export const teamBin = () => env.TEAM_SELF || join(import.meta.dirname, '../../bin/team');
