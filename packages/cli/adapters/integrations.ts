// Tracker and project scripts, run by the hooks of `.team/config.yaml`.
import { spawn } from 'node:child_process';
import type { HookRunner, Tracker } from '../ports/integrations.ts';

/** `tracker.type: none`. A Jizen or GitHub tracker is another Tracker. */
export const noTracker: Tracker = { sync: () => Promise.resolve() };

export const scriptHooks = (worktree: string): HookRunner => ({
  run: (script, event) =>
    new Promise((resolve, reject) => {
      const child = spawn(script, { cwd: worktree, stdio: ['pipe', 'inherit', 'inherit'] });
      child.on('error', reject);
      child.on('exit', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`hook ${script} exited ${String(code)}`));
        }
      });
      child.stdin.end(JSON.stringify(event));
    }),
});
