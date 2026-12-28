// What the commands read from .team/config.yaml.
import { join } from 'node:path';
import { array, object, string, text, unknown } from './json.ts';
import { loadConfig } from './load.ts';

export type Project = ReturnType<typeof readProject>;

const scalar = (value: unknown) => (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '');
const list = (value: unknown) => (array(unknown)(value) ?? []).map((item) => scalar(item));

export function readProject(teamDirectory: string) {
  const file = join(teamDirectory, 'config.yaml');
  const config = object(loadConfig(file));
  const commands = object(config.commands);
  const matt = object(config.matt);
  const models = object(config.models);
  return {
    file,
    base: text(object(config.branches).base) || 'main',
    worktreeLinks: array(string)(config.worktree_links) ?? [],
    verify: (Array.isArray(commands.verify) ? list(commands.verify) : [scalar(commands.verify)]).filter(Boolean),
    parallel: commands.parallel === true,
    serial: commands.serial ? scalar(commands.serial) : '',
    glossary: scalar(matt.glossary),
    adr: scalar(matt.adr),
    humanOnly: list(config.human_only),
    gortex: config.gortex === 'on' || config.gortex === true,
    catalog: object(models.catalog),
    tiers: object(models.tiers),
    roles: object(models.roles),
  };
}
