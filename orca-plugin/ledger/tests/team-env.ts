import { env as processEnv } from '../config.ts';
// Import this first in a test file: the team root, skills directory and lock are read when modules load.
// The fixture team makes roles, skills and skill docs the same on every machine and over time.
import { join } from 'node:path';
const team = join(import.meta.dirname, 'fixtures/team');
processEnv.AGENT_TEAM_HOME = team;
processEnv.AGENT_SKILLS_DIR = join(team, 'skills');
processEnv.AGENT_SKILL_LOCK = join(team, 'no-skill-lock.json');
// The golden files were recorded at UTC+7: calendar days and hour buckets depend on the zone, so pin it for every test.
processEnv.TZ = 'Asia/Ho_Chi_Minh';
// Fixture repositories must not depend on the developer's Git configuration (commit signing, object format,
// templates, hooks, log options): commit ids are compared exactly, and the code under test runs git itself.
processEnv.GIT_CONFIG_GLOBAL = '/dev/null';
processEnv.GIT_CONFIG_NOSYSTEM = '1';
processEnv.GIT_TERMINAL_PROMPT = '0';
