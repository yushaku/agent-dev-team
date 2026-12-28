// run.json of a feature, in <main checkout>/.team/<feature>/. Every change goes through updateState.
import { existsSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { object, parse, text } from '../config/json.ts';
import { featureFromEnv } from '../config/env.ts';
import { Refusal } from '../config/refusal.ts';
import { withLock } from './lock.ts';
import { mainCheckout, toplevel } from './repo.ts';

export type State = Record<string, unknown>;

export const teamDir = () => join(mainCheckout(), '.team');
export const featureDir = (feature: string) => join(teamDir(), feature);
const stateFile = (dir: string) => join(dir, 'run.json');
export const hasState = (feature: string) => existsSync(stateFile(featureDir(feature)));

export function readState(dir: string): State {
  return object(parse(readFileSync(stateFile(dir), 'utf8')));
}

function write(dir: string, state: State) {
  const tmp = `${stateFile(dir)}.tmp.${String(process.pid)}`;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n');
  renameSync(tmp, stateFile(dir));
}

/** The first run.json of a feature; a run.json that appeared meanwhile is kept and refused. */
export function createState(dir: string, state: State) {
  withLock(dir, () => {
    if (existsSync(stateFile(dir))) {
      throw new Refusal(`${stateFile(dir)} appeared while creating the Run (${text(state.run)}); it was not overwritten`);
    }
    write(dir, state);
  });
}

/** Read-modify-write under the feature's lock, then an atomic rename. A `change` that throws writes nothing. */
export function updateState(dir: string, change: (state: State) => State) {
  withLock(dir, () => {
    write(dir, change(readState(dir)));
  });
}

/** `path` with its symlinks resolved; as given when it does not exist. */
export function real(path: string) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** The Run records under .team/<name>. A run.json that is not one is an input file; a Run's own folder is not searched. */
function runsUnder(name: string): { feature: string; state: State }[] {
  return readdirSync(featureDir(name), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const feature = join(name, entry.name);
      const state = hasState(feature) ? readState(featureDir(feature)) : {};
      return state.feature === feature && state.run && state.workspace ? [{ feature, state }] : runsUnder(feature);
    });
}

/** The features of this repo whose Run is not closed, also nested names such as group/z. */
export function openRuns() {
  return runsUnder('')
    .filter(({ state }) => !state.closed)
    .map(({ feature }) => feature);
}

/** $TEAM_FEATURE, else the feature whose workspace is this checkout, else the only feature. */
export function inferFeature() {
  const named = featureFromEnv();
  if (named) {
    return named;
  }
  const dir = teamDir();
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => hasState(f)) : [];
  const top = real(toplevel());
  const here = all.filter((f) => real(text(object(readState(featureDir(f)).workspace).path)) === top);
  const [only, ...more] = here.length === 0 ? all : here;
  if (only && more.length === 0) {
    return only;
  }
  throw new Refusal(`which feature? pass it as the first argument or set TEAM_FEATURE (features: ${all.join(',')})`);
}
