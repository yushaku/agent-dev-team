// The feature a command works on, and the project config.
import { readProject } from '../config/project.ts';
import { Refusal } from '../config/refusal.ts';
import { featureDir, hasState, inferFeature, teamDir } from '../state/store.ts';

/** Reads config.yaml first, so a bad one is refused by every command. */
export function open(named: string | undefined) {
  const project = readProject(teamDir());
  const feature = named ?? inferFeature();
  if (!hasState(feature)) {
    throw new Refusal(`no ${featureDir(feature)}/run.json; run: team init ${feature} --objective ...`);
  }
  return { feature, dir: featureDir(feature), project };
}
