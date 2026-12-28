// The feature a command works on, and the project config.
import { readProject } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { text } from '../config/json.ts';
import { bindRun } from '../orca/run.ts';
import { featureDir, hasState, inferFeature, readState, teamDir } from '../state/store.ts';

/** Reads config.yaml first, so a bad one is refused by every command. */
export function open(named: string | undefined) {
  const project = readProject(teamDir());
  const feature = named ?? inferFeature();
  if (!hasState(feature)) {
    throw new Refusal(`no ${featureDir(feature)}/run.json; run: team init ${feature} --objective ...`);
  }
  return { feature, dir: featureDir(feature), project };
}

/** `open`, for a command that acts on the Run in Orca: the session is bound to it first. */
export function openRun(named: string | undefined) {
  const found = open(named);
  bindRun(text(readState(found.dir).run));
  return found;
}
