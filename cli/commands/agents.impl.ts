import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkModels } from '../agents/check.ts';
import { inventory } from '../agents/inventory.ts';
import { table } from '../agents/table.ts';
import { readProject } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { teamDir } from '../state/store.ts';
import type { AgentsFlags } from './agents.spec.ts';
import { say } from './output.ts';

function project() {
  let dir: string;
  try {
    dir = teamDir();
  } catch (error) {
    throw new Refusal('agents --check: run inside the repo', { cause: error });
  }
  if (!existsSync(join(dir, 'config.yaml'))) {
    throw new Refusal(`agents --check: no ${join(dir, 'config.yaml')}`);
  }
  return readProject(dir);
}

export function runAgents({ json, check }: AgentsFlags) {
  if (json && check) {
    throw new Refusal('agents: --json and --check are exclusive');
  }
  if (!check) {
    const agents = inventory();
    say(json ? JSON.stringify({ agents }, null, 2) : table(agents));
    return;
  }
  const config = project();
  const { errors, warnings } = checkModels(inventory(), config);
  for (const line of [...warnings.map((w) => `warn:  ${w}`), ...errors.map((e) => `error: ${e}`)]) {
    say(line);
  }
  if (errors.length > 0) {
    say(`models: ${String(errors.length)} error(s)`);
    process.exitCode = 1;
  } else {
    say(`models: ok${warnings.length > 0 ? ` (${String(warnings.length)} warning(s))` : ''}`);
  }
}
