import { existsSync, readFileSync } from 'node:fs';
import { Refusal } from './refusal.ts';
import { parseYaml } from './yaml.ts';

/** The parsed config file; `{}` when there is none. */
export function loadConfig(file: string): unknown {
  if (!existsSync(file)) {
    return {};
  }
  try {
    return parseYaml(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Refusal(`cannot read ${file}: ${(error as Error).message} (team reads a YAML subset: maps, lists, [..], {..}, scalars)`, { cause: error });
  }
}
