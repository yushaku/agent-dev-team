// Orca keeps one bound Run per session, and another feature's `init` moves it: bind before acting on a feature's Run.
import { object, text } from '../config/json.ts';
import { Refusal } from '../config/refusal.ts';
import { orcaCall } from './client.ts';

/** Binds this session to `run` unless it already is, saying so on stderr (stdout is some commands' JSON). */
export function bindRun(run: string) {
  if (!run) {
    throw new Refusal('run.json: no run; fix the file, nothing was changed');
  }
  const current = text(object(orcaCall(['orchestration', 'run-current'])).runId);
  if (current === run) {
    return;
  }
  const bound = current || 'none';
  try {
    orcaCall(['orchestration', 'run-use', '--id', run]);
  } catch (error) {
    throw new Refusal(`${(error as Error).message}\nteam: run-use refused: this session's Run is ${bound}, run.json's Run is ${run}; nothing changed`);
  }
  process.stderr.write(`team: bound this session to Run ${run} (was ${bound})\n`);
}
