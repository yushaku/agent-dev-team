// Tracker and project scripts, run by the hooks of `.team/config.yaml`.
import { spawn } from 'node:child_process';
import type { HookRunner, Tracker } from '../ports/integrations.ts';

/** `tracker.type: none`. A Jizen or GitHub tracker is another Tracker. */
export const noTracker: Tracker = { sync: () => Promise.resolve() };

export const scriptHooks = (cwd: string): HookRunner => ({
  run: (script, event) =>
    new Promise((resolve, reject) => {
      const child = spawn(script, { cwd, stdio: ['pipe', 'inherit', 'inherit'] });
      child.on('error', reject);
      child.on('exit', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`hook ${script} exited ${String(code)}`));
        }
      });
      child.stdin.on('error', () => {
        // The script exited without reading the event; its exit code says how it went.
      });
      child.stdin.end(JSON.stringify(event));
    }),
});
