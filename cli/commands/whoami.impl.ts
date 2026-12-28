import { identity } from '../orca/identity.ts';
import { say } from './output.ts';

export function runWhoami() {
  say(JSON.stringify(identity()));
}
